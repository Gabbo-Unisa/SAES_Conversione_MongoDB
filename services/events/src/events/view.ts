import { eventState, type EventState } from '@eventflow/event-contracts';
import type {
  CategoryDocument,
  ChangeAlert,
  EventDocument,
  PublicationFields,
  SaleChange,
} from '../collections';
import { storedView, type SeatLayout } from './configuration';

/** Stato dell'evento adesso: In corso e Concluso si ricavano da inizio e fine. */
export const stateOf = (
  event: Pick<EventDocument, 'publication' | 'configuration'>,
  now: Date,
): EventState =>
  eventState(
    {
      status: event.publication?.state === 'PUBLISHED' ? 'PUBBLICATO' : 'BOZZA',
      schedule: event.configuration,
    },
    now,
  );

export function publicationView(publication: PublicationFields) {
  const { requestedAt, publishedAt } = publication;
  const { state, version, attempt, failureCode, snapshotHash } = publication;
  const { desiredPaused, acknowledgedPaused, commandVersion, acknowledgedVersion } = publication;
  return {
    state,
    version,
    attempt,
    failureCode,
    snapshotHash,
    desiredPaused,
    acknowledgedPaused,
    commandVersion,
    acknowledgedVersion,
    requestedAt: requestedAt.toISOString(),
    publishedAt: publishedAt?.toISOString() ?? null,
  };
}

/** A che punto è l'ultima modifica fatta dopo la pubblicazione. */
const saleChangeView = ({ version, state, requestedAt, refusal }: SaleChange) => ({
  version,
  state,
  requestedAt: requestedAt.toISOString(),
  refusal,
});

/** Com'è andato l'avviso ai clienti dell'ultimo cambio di data, ora o luogo. */
const changeAlertView = ({ version, changedAt, outcome, recipients, sent }: ChangeAlert) => ({
  version,
  changedAt: changedAt.toISOString(),
  outcome,
  recipients,
  sent,
});

/**
 * L'evento come lo vede il suo organizzatore. La categoria può non esistere più (eliminata) o
 * essere disattivata: in quel caso la bozza lo segnala (UC-EVT-02, passo 2).
 */
export function eventView(
  event: EventDocument,
  category: CategoryDocument | null | undefined,
  now: Date,
) {
  return {
    id: event._id,
    organizationId: event.organizerId,
    title: event.title,
    description: event.description,
    state: stateOf(event, now),
    categoryId: event.categoryId,
    category: category ? { id: category._id, name: category.name, active: category.active } : null,
    coverId: event.coverId,
    revision: event.revision,
    configuration: event.configuration && storedView(event.configuration),
    draftConfiguration: event.draftConfiguration ?? null,
    publication: event.publication && publicationView(event.publication),
    saleChange: event.saleChange ? saleChangeView(event.saleChange) : null,
    changeAlert: event.changeAlert ? changeAlertView(event.changeAlert) : null,
    createdAt: event.createdAt.toISOString(),
  };
}

/** Il dettaglio aggiunge la disposizione dei posti, che negli elenchi non c'è. */
export function eventDetail(
  event: EventDocument,
  category: CategoryDocument | null | undefined,
  layout: SeatLayout | null | undefined,
  now: Date,
) {
  const view = eventView(event, category, now);
  // null: l'evento non ha posti numerati. undefined: la disposizione non è stata letta.
  if (view.configuration && layout === undefined)
    throw new Error(`Manca la disposizione dei posti: ${event._id}`);
  return {
    ...view,
    configuration:
      view.configuration && layout !== undefined
        ? { ...view.configuration, ...(layout ? { layout } : {}) }
        : null,
  };
}
