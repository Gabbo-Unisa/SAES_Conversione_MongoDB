import {
  EVENT_EVENTS,
  provisionResultSchema,
  type EventEnvelope,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { Database } from '../database';
import { lockOrganization } from '../organizations/access';
import { AvailabilityConsumer } from './availability-consumer';
import { publicProjection } from '../public-catalog/projection';
import { FailureConsumer } from './failure-consumer';
import { IdentityConsumer } from '../organizations/identity-consumer';
import { announceEvent } from '../events/announce';

export class PublicationConsumer {
  constructor(private readonly db: Database) {}
  async handle(event: EventEnvelope) {
    // Organizzatori e addetti creati o modificati in Identity (passo 2b).
    if (event.producer === 'identity') return new IdentityConsumer(this.db).handle(event);
    if (event.eventType === 'SaleProvisionFailed.v1')
      return new FailureConsumer(this.db).handle(event);
    if (event.eventType === 'SaleAvailabilityChanged.v1')
      return new AvailabilityConsumer(this.db).handle(event);
    const result = provisionResultSchema.safeParse(event.data);
    if (event.producer !== 'booking' || event.eventType !== 'SaleProvisioned.v1' || !result.success)
      throw new PermanentMessageError('Invalid publication confirmation');
    await this.db.$transaction(async (tx) => {
      const draft = await tx.eventDraft.findUnique({ where: { id: event.aggregateId } });
      if (!draft) throw new PermanentMessageError('Unknown event');
      await lockOrganization(tx, draft.organizationId);
      if (await tx.inbox.findUnique({ where: { eventId: event.eventId } })) return;
      const publication = await tx.publication.findUnique({ where: { eventId: draft.id } });
      if (
        !publication ||
        publication.version !== event.aggregateVersion ||
        publication.snapshotHash !== result.data.snapshotHash
      )
        throw new PermanentMessageError('Publication snapshot mismatch');
      // Read the current cover under the organization lock: it may change during provisioning.
      const current = await tx.eventDraft.findUniqueOrThrow({ where: { id: draft.id } });
      if (publication.state !== 'PUBLISHED') {
        await tx.publicEvent.create({ data: publicProjection(draft.id, current.configuration) });
        await tx.publication.update({
          where: { eventId: draft.id },
          data: { state: 'PUBLISHED', publishedAt: new Date(), failureCode: null },
        });
        // UC-EVT-04: l'evento pubblicato diventa visibile allo staff assegnato (Ticket).
        await announceEvent(tx, draft.id, EVENT_EVENTS.published);
        if (current.coverId)
          await tx.coverAsset.update({ where: { id: current.coverId }, data: { isPublic: true } });
      }
      await tx.inbox.create({ data: { eventId: event.eventId } });
    });
  }
}
