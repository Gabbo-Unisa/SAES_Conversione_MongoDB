import { ApiError, type UserIdentity } from '@eventflow/service-runtime';
import { Database } from '../database';
import { lockOrganization, requireMembership } from './access';

/**
 * Le persone dell'organizzazione: il gestore e gli addetti. Le crea, rinomina, disattiva e
 * riattiva Identity (UC-STF-01); qui il gestore le vede e assegna gli addetti agli eventi
 * (UC-STF-02).
 */
export class MembershipService {
  constructor(private readonly db: Database) {}
  async list(actor: UserIdentity, organizationId: string) {
    await requireMembership(this.db, actor, organizationId, ['OWNER']);
    return {
      members: await this.db.membership.findMany({
        where: { organizationId },
        orderBy: [{ role: 'asc' }, { familyName: 'asc' }, { createdAt: 'asc' }],
        take: 500,
        select: {
          userSubject: true,
          email: true,
          role: true,
          givenName: true,
          familyName: true,
          staffCode: true,
          active: true,
          assignments: { select: { eventId: true } },
        },
      }),
    };
  }
  async assignEvent(
    actor: UserIdentity,
    organizationId: string,
    userSubject: string,
    eventId: string,
    assigned: boolean,
  ) {
    return this.db.$transaction(async (tx) => {
      await lockOrganization(tx, organizationId);
      await requireMembership(tx, actor, organizationId, ['OWNER']);
      const member = await tx.membership.findUnique({
        where: { organizationId_userSubject: { organizationId, userSubject } },
      });
      const event = await tx.eventDraft.findFirst({ where: { organizationId, id: eventId } });
      if (!member || !event) throw new ApiError(404, 'NOT_FOUND', 'Membro o evento non trovato.');
      if (member.role !== 'STAFF')
        throw new ApiError(
          409,
          'NOT_CHECK_IN_STAFF',
          'L’assegnazione serve solo agli addetti agli ingressi.',
        );
      if (assigned && !member.active)
        throw new ApiError(
          409,
          'STAFF_DEACTIVATED',
          'L’addetto è disattivato: riattivalo prima di assegnarlo a un evento.',
        );
      const key = { organizationId, userSubject, eventId };
      if (assigned)
        await tx.staffAssignment.upsert({
          where: { organizationId_userSubject_eventId: key },
          create: key,
          update: {},
        });
      else await tx.staffAssignment.deleteMany({ where: key });
      await tx.auditEntry.create({
        data: {
          organizationId,
          actorSubject: actor.subject,
          action: assigned ? 'staff.assigned' : 'staff.unassigned',
          targetId: userSubject,
          details: { eventId },
        },
      });
      return { assigned };
    });
  }
}
