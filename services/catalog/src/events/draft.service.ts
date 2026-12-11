import { ApiError, parseInput, type UserIdentity } from '@eventflow/service-runtime';
import { configurationSchema } from './configuration';
import { publicationSelect } from '../publication/view';
import { Database } from '../database';
import { lockOrganization, requireMembership } from '../organizations/access';
import { DEFAULT_CATALOG_MAXIMUM_PRICE_MINOR } from '../config';
import { EVENT_EVENTS } from '@eventflow/event-contracts';
import { announceEvent } from './announce';

const DRAFT_LIST_LIMIT = 100;

export class DraftService {
  constructor(
    private readonly db: Database,
    private readonly maximumPriceMinor = DEFAULT_CATALOG_MAXIMUM_PRICE_MINOR,
  ) {}
  async configure(
    actor: UserIdentity,
    organizationId: string,
    id: string,
    revision: number,
    input: unknown,
  ) {
    const configuration = parseInput(configurationSchema, input);
    if (configuration.categories.some((category) => category.priceMinor > this.maximumPriceMinor))
      throw new ApiError(422, 'PRICE_LIMIT', 'Il prezzo supera il limite ammesso.', {
        categories: [`Al massimo ${this.maximumPriceMinor} centesimi di euro.`],
      });
    return this.db.$transaction(async (tx) => {
      await lockOrganization(tx, organizationId);
      await requireMembership(tx, actor, organizationId, ['OWNER']);
      const event = await tx.eventDraft.findFirst({
        where: { id, organizationId },
        include: { publication: { select: publicationSelect } },
      });
      if (!event) throw new ApiError(404, 'NOT_FOUND', 'Evento non trovato.');
      if (event.publication)
        throw new ApiError(
          409,
          'SALE_FROZEN',
          'Date, posti e prezzi sono fissati alla pubblicazione.',
        );
      if (event.revision !== revision)
        throw new ApiError(
          409,
          'DRAFT_CHANGED',
          'La bozza è già stata modificata. Ricarica la pagina e ripeti le modifiche.',
        );
      const updated = await tx.eventDraft.update({
        where: { id },
        data: { configuration, revision: { increment: 1 } },
      });
      await announceEvent(tx, id, EVENT_EVENTS.updated);
      await tx.auditEntry.create({
        data: {
          organizationId,
          actorSubject: actor.subject,
          action: 'draft.configured',
          targetId: id,
          details: { revision: updated.revision },
        },
      });
      return updated;
    });
  }
  // Lo staff vede i suoi eventi in Ticket (UC-ACS-01), non le bozze del catalogo.
  async list(actor: UserIdentity, organizationId: string) {
    await requireMembership(this.db, actor, organizationId, ['OWNER', 'MANAGER']);
    return {
      events: await this.db.eventDraft.findMany({
        where: { organizationId },
        include: { publication: { select: publicationSelect } },
        orderBy: { createdAt: 'desc' },
        take: DRAFT_LIST_LIMIT,
      }),
    };
  }
  async get(actor: UserIdentity, organizationId: string, id: string) {
    await requireMembership(this.db, actor, organizationId, ['OWNER', 'MANAGER']);
    const event = await this.db.eventDraft.findFirst({
      include: { publication: { select: publicationSelect } },
      where: { id, organizationId },
    });
    if (!event) throw new ApiError(404, 'NOT_FOUND', 'Evento non trovato.');
    return event;
  }
  async save(
    actor: UserIdentity,
    organizationId: string,
    data: { title: string; description: string },
    id?: string,
  ) {
    return this.db.$transaction(async (tx) => {
      await lockOrganization(tx, organizationId);
      await requireMembership(tx, actor, organizationId, ['OWNER']);
      if (id) {
        const current = await tx.eventDraft.findFirst({
          where: { id, organizationId },
          include: { publication: { select: publicationSelect } },
        });
        if (!current) throw new ApiError(404, 'NOT_FOUND', 'Evento non trovato.');
        if (current.publication && current.title !== data.title)
          throw new ApiError(
            409,
            'SALE_FROZEN',
            'Il nome è fissato alla pubblicazione. Puoi cambiare descrizione e locandina.',
          );
      }
      const event = id
        ? await tx.eventDraft.update({
            where: { id },
            data: { ...data, revision: { increment: 1 } },
          })
        : await tx.eventDraft.create({ data: { organizationId, ...data } });
      await announceEvent(tx, event.id, id ? EVENT_EVENTS.updated : EVENT_EVENTS.created);
      await tx.auditEntry.create({
        data: {
          organizationId,
          actorSubject: actor.subject,
          action: id ? 'draft.updated' : 'draft.created',
          targetId: event.id,
          details: {},
        },
      });
      return event;
    });
  }
}
