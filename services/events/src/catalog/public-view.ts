import type { Db } from 'mongodb';
import type { SearchDocument } from '@eventflow/event-contracts';
import { categoriesById } from '../categories/category.service';
import type { EventDocument } from '../collections';
import { organizerNames } from '../organizers/organizers';
import { stateOf } from '../events/view';

/** I campi di un evento pubblicato che servono al pubblico: niente posti né dati interni. */
export const publicFields = {
  organizerId: 1,
  title: 1,
  description: 1,
  categoryId: 1,
  coverId: 1,
  configuration: 1,
  listing: 1,
  'publication.state': 1,
} as const;
export type PublishedEvent = Pick<
  EventDocument,
  | '_id'
  | 'organizerId'
  | 'title'
  | 'description'
  | 'categoryId'
  | 'coverId'
  | 'configuration'
  | 'listing'
  | 'publication'
>;

/** Il testo scritto dall'utente è cercato alla lettera, non come espressione regolare. */
export const literal = (value: string) => value.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
export const contains = (value: string) => ({ $regex: literal(value), $options: 'i' });

/**
 * Trasforma gli eventi nel formato pubblico, con i nomi di categoria e organizzatore. I nomi non
 * sono copiati negli eventi: una categoria rinominata cambia subito ovunque (UC-ADM-02, 3a).
 */
export async function publicViews(
  db: Db,
  events: PublishedEvent[],
  now: Date,
): Promise<SearchDocument[]> {
  const [categories, organizerName] = await Promise.all([
    categoriesById(
      db,
      events.map((event) => event.categoryId),
    ),
    organizerNames(
      db,
      events.map((event) => event.organizerId),
    ),
  ]);
  return events.map((event) => {
    const { configuration, listing, categoryId } = event;
    const category = categories.get(categoryId ?? '');
    const state = stateOf(event, now);
    if (!configuration || !listing || !category || state === 'BOZZA')
      throw new Error(`Evento pubblicato senza dati: ${event._id}`);
    return {
      id: event._id,
      title: event.title,
      description: event.description,
      state,
      organizer: { id: event.organizerId, name: organizerName(event.organizerId) },
      category: { id: category._id, name: category.name },
      venueName: configuration.venueName,
      city: configuration.city,
      address: configuration.address,
      timeZone: configuration.timeZone,
      startsAt: configuration.startsAt.toISOString(),
      endsAt: configuration.endsAt.toISOString(),
      localDate: listing.localDate,
      minPriceMinor: listing.minPriceMinor,
      currency: configuration.currency,
      capacity: listing.capacity,
      coverId: event.coverId,
    };
  });
}

/** Il dettaglio aggiunge categorie di biglietto e periodo di vendita (UC-CAT-01, passo 5). */
export async function publicDetail(db: Db, event: PublishedEvent, now: Date) {
  const [view] = await publicViews(db, [event], now);
  const { configuration, listing } = event;
  if (!view || !configuration || !listing)
    throw new Error(`Evento pubblicato senza dati: ${event._id}`);
  return {
    ...view,
    salesStartsAt: configuration.salesStartsAt.toISOString(),
    salesEndsAt: configuration.salesEndsAt.toISOString(),
    ticketCategories: listing.ticketCategories,
  };
}
