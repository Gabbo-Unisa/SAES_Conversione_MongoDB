import type { UserIdentity } from '@eventflow/service-runtime';
import { Database } from '../database';
import { requireMembership } from './access';

const ORGANIZATION_LIST_LIMIT = 100;

/**
 * Le organizzazioni (gli organizzatori della traccia) nascono e cambiano nome in Identity
 * (UC-ADM-01): qui si leggono soltanto. Le crea IdentityConsumer dai messaggi organizzatore.*.
 */
export class OrganizationService {
  constructor(private readonly db: Database) {}

  async list(actor: UserIdentity) {
    const memberships = await this.db.membership.findMany({
      where: { userSubject: actor.subject, active: true },
      include: { organization: true },
      orderBy: { createdAt: 'asc' },
      take: ORGANIZATION_LIST_LIMIT,
    });
    return {
      organizations: memberships.map(({ organization, role }) => ({
        id: organization.id,
        name: organization.name,
        role,
      })),
    };
  }
  async get(actor: UserIdentity, id: string) {
    const member = await requireMembership(this.db, actor, id);
    const organization = await this.db.organization.findUniqueOrThrow({ where: { id } });
    return { id, name: organization.name, role: member.role };
  }
  async audit(actor: UserIdentity, id: string) {
    await requireMembership(this.db, actor, id, ['OWNER']);
    return {
      entries: await this.db.auditEntry.findMany({
        where: { organizationId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50,
      }),
    };
  }

  /** UC-ADM-01, flusso 1a: quanti eventi ha già pubblicato ogni organizzatore (solo admin). */
  async publishedEvents() {
    const rows = await this.db.$queryRaw<{ organizationId: string; published: bigint }[]>`
      SELECT event."organizationId", count(*) AS published
      FROM "Publication" AS publication
      JOIN "EventDraft" AS event ON event."id" = publication."eventId"
      WHERE publication."state" = 'PUBLISHED'
      GROUP BY event."organizationId"`;
    return {
      organizations: rows.map((row) => ({
        organizationId: row.organizationId,
        publishedEvents: Number(row.published),
      })),
    };
  }
}
