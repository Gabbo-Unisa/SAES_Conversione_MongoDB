import type { UserIdentity } from '@eventflow/service-runtime';
import { Database } from '../database';
import { requireMembership } from './access';

/**
 * Le persone dell'organizzazione: il gestore e gli addetti. Le crea, rinomina, disattiva e
 * riattiva Identity (UC-STF-01); qui il gestore vede se il catalogo è allineato. Le assegnazioni
 * agli eventi (UC-STF-02) sono in Ticket dal passo 4a.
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
        },
      }),
    };
  }
}
