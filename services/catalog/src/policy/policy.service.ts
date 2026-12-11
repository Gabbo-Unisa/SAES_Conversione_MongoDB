import { Database } from '../database';

export type PolicyRequest = {
  actorSubject: string;
  organizationId: string;
  eventId?: string | undefined;
  action: 'events:read' | 'events:write' | 'members:manage' | 'check-in' | 'orders:refund';
};
export class PolicyService {
  constructor(private readonly db: Database) {}
  async check(input: PolicyRequest) {
    const { organizationId, actorSubject, eventId, action } = input;
    const member = await this.db.membership.findUnique({
      where: { organizationId_userSubject: { organizationId, userSubject: actorSubject } },
    });
    // Un addetto disattivato non può più fare nulla (UC-STF-01, flusso 3b).
    if (!member || !member.active) return { allowed: false };
    if (
      eventId &&
      !(await this.db.eventDraft.findFirst({ where: { id: eventId, organizationId } }))
    )
      return { allowed: false };
    if (action === 'check-in') return { allowed: false };
    // Dal passo 4a lo staff lavora solo in Ticket (assegnazioni e ingressi): qui decide il gestore.
    return { allowed: member.role === 'OWNER' };
  }
}
