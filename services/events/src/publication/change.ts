import type { ClientSession, Db } from 'mongodb';
import { message } from '@eventflow/event-contracts';
import { enqueue } from '@eventflow/mongo';
import { ApiError } from '@eventflow/service-runtime';
import { collections, type EventDocument, type SaleChange } from '../collections';
import { splitConfiguration, type EventConfiguration } from '../events/configuration';
import { stateOf } from '../events/view';
import { prepareSale } from './checks';

/**
 * Chiede a Reservation di modificare un evento in vendita (UC-EVT-02, UC-EVT-03). Va chiamata nella
 * transazione che ha letto l'evento; restituisce i campi da salvare. Titolo, luogo, date, prezzi e
 * posti nuovi diventano visibili solo con la risposta vendita.modificata (confirmations.ts).
 */
export async function requestSaleChange(
  db: Db,
  session: ClientSession,
  event: EventDocument,
  title: string,
  configuration: EventConfiguration,
  now: Date,
): Promise<{ saleChange: SaleChange }> {
  const { publication, saleChange, configuration: current } = event;
  if (!publication || !current) throw new Error('L’evento non è in vendita');
  if (saleChange?.state === 'PENDING')
    throw new ApiError(
      409,
      'CHANGE_PENDING',
      'La modifica precedente è ancora in corso. Aspetta qualche secondo e riprova.',
    );
  const { stored, layout } = splitConfiguration(configuration);
  if (stateOf(event, now) === 'IN_CORSO') {
    // Flusso 2b: a evento iniziato date, luogo e titolo non si toccano più.
    const fixed = ['venueName', 'city', 'address', 'timeZone', 'startsAt', 'endsAt'] as const;
    if (title !== event.title || fixed.some((field) => differs(current[field], stored[field])))
      throw new ApiError(
        409,
        'EVENT_STARTED',
        'L’evento è in corso: titolo, date e luogo non si possono più cambiare.',
      );
  } else if (stored.startsAt <= now)
    throw new ApiError(422, 'START_IN_PAST', 'L’inizio dell’evento deve essere nel futuro.', {
      'configuration.startsAt': ['Scegli una data futura.'],
    });

  const version = (saleChange?.version ?? 0) + 1;
  const { request, listing } = changeRequest(event, title, configuration, version);
  await collections(db).pendingLayouts.replaceOne(
    { _id: event._id },
    { layout: layout ?? null },
    { session, upsert: true },
  );
  await enqueue(db, session, request);
  return {
    saleChange: {
      version,
      state: 'PENDING',
      requestedAt: now,
      next: { title, configuration: stored, listing },
      refusal: null,
    },
  };
}

/** La domanda a Reservation: l'evento completo, com'è dopo la modifica. */
export function changeRequest(
  event: EventDocument,
  title: string,
  configuration: EventConfiguration,
  changeVersion: number,
) {
  if (!event.publication) throw new Error('L’evento non è in vendita');
  const { data, listing } = prepareSale({ organizerId: event.organizerId, title }, configuration);
  const request = message(
    'events',
    'vendita.modifica-richiesta',
    event._id,
    event.publication.version,
    { ...data, changeVersion },
  );
  return { request, listing };
}

const differs = (a: string | Date, b: string | Date) => a.valueOf() !== b.valueOf();
