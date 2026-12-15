import { createHash } from 'node:crypto';
import { provisionSchema, type EventEnvelope } from '@eventflow/event-contracts';
import type { CategoryDocument, EventDocument } from '../collections';
import {
  configurationSchema,
  listingFields,
  materializeSeats,
  splitConfiguration,
  storedView,
  type EventConfiguration,
  type SeatLayout,
} from '../events/configuration';

/** Cosa manca per pubblicare, e in quale parte dell'evento si corregge. */
export type PublicationProblem = {
  section: 'details' | 'cover' | 'sales';
  message: string;
};

/**
 * Le condizioni per pubblicare (UC-EVT-04, passo 2): dati completi, categoria di evento attiva,
 * inizio futuro, almeno un posto in vendita, vendita che finisce entro l'inizio (questo lo controlla
 * già configurationSchema). Se tutto va bene prepara anche i dati per la messa in vendita.
 */
export function checkPublication(
  event: EventDocument,
  category: CategoryDocument | undefined,
  // null: nessun posto numerato. undefined: la disposizione non è stata ancora salvata.
  layout: SeatLayout | null | undefined,
  now: Date,
) {
  const problems: PublicationProblem[] = [];
  const problem = (section: PublicationProblem['section'], message: string) =>
    problems.push({ section, message });
  if (!event.description.trim()) problem('details', 'Scrivi la descrizione dell’evento.');
  if (!event.categoryId) problem('details', 'Scegli la categoria dell’evento.');
  else if (!category?.active)
    problem(
      'details',
      'La categoria scelta non è più disponibile: scegli una categoria di evento attiva.',
    );
  if (!event.coverId) problem('cover', 'Carica la locandina.');
  if (!event.configuration || layout === undefined) {
    problem('sales', 'Compila luogo, date, categorie di biglietto e posti.');
    return { problems, sale: null };
  }
  if (event.configuration.startsAt <= now)
    problem('sales', 'L’inizio dell’evento deve essere nel futuro.');
  else if (event.configuration.salesEndsAt <= now)
    problem('sales', 'La fine della vendita deve essere nel futuro.');
  const parsed = configurationSchema.safeParse({
    ...storedView(event.configuration),
    ...(layout ? { layout } : {}),
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) problem('sales', issue.message);
    return { problems, sale: null };
  }
  return { problems, sale: prepareSale(event, parsed.data) };
}

/** I dati che Reservation riceve per mettere in vendita un evento, e quelli per il catalogo. */
export function prepareSale(
  event: Pick<EventDocument, 'organizerId' | 'title'>,
  configuration: EventConfiguration,
) {
  const seats = materializeSeats(configuration);
  const seatIds = new Set(seats.map((seat) => seat.seatId));
  const map = configuration.layout?.map;
  const snapshot = provisionSchema.parse({
    organizationId: event.organizerId,
    title: event.title,
    currency: configuration.currency,
    timeZone: configuration.timeZone,
    venueName: configuration.venueName,
    city: configuration.city,
    address: configuration.address,
    startsAt: configuration.startsAt,
    endsAt: configuration.endsAt,
    salesStartsAt: configuration.salesStartsAt,
    salesEndsAt: configuration.salesEndsAt,
    categories: configuration.categories,
    seats,
    ...(map
      ? { seatMap: { ...map, seats: map.seats.filter(({ seatId }) => seatIds.has(seatId)) } }
      : {}),
  });
  const json = JSON.stringify(snapshot);
  return {
    // Il messaggio viaggia come JSON: i campi facoltativi non valorizzati spariscono.
    data: JSON.parse(json) as EventEnvelope['data'],
    snapshotHash: createHash('sha256').update(json).digest('hex'),
    listing: listingFields(splitConfiguration(configuration).stored, seats),
  };
}
