import { EVENT_CURRENCY } from '@eventflow/event-contracts';
import { DISPLAY_LOCALE, formatMoney } from '@eventflow/ui/format';

const dateFormatters = new Map<string, Intl.DateTimeFormat>();
const maximumCachedTimeZones = 32;

export function formatEventDateTime(instant: string, timeZone: string) {
  let formatter = dateFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone,
    });
    // Bound memory even when events use many different timezone names or aliases.
    if (dateFormatters.size === maximumCachedTimeZones) dateFormatters.clear();
    dateFormatters.set(timeZone, formatter);
  }
  return formatter.format(new Date(instant));
}

type Place = { venueName: string; address: string; city: string };

/** Il nome del luogo può coincidere con l'inizio dell'indirizzo: in quel caso non si ripete. */
export function venueAddress({ venueName, address }: Pick<Place, 'venueName' | 'address'>) {
  return address.startsWith(venueName) ? address : `${venueName}, ${address}`;
}

/** Il luogo in breve, per le schede del catalogo. */
export function formatPlace({ venueName, city }: Pick<Place, 'venueName' | 'city'>) {
  return `${venueName}, ${city}`;
}

/** Perché una categoria di biglietto adesso non si può comprare (UC-EVT-03). */
export function categoryNote(
  category: { state: string; salesStartsAt: string } | undefined,
  timeZone: string,
) {
  return category?.state === 'SCHEDULED'
    ? `in vendita da ${formatEventDateTime(category.salesStartsAt, timeZone)}`
    : 'vendite chiuse';
}

/** Il periodo in cui si vende una categoria, nel fuso dell'evento (UC-CAT-01, passo 6). */
export function salePeriod(
  category: { salesStartsAt: string; salesEndsAt: string },
  timeZone: string,
) {
  return `In vendita dal ${formatEventDateTime(category.salesStartsAt, timeZone)} al ${formatEventDateTime(category.salesEndsAt, timeZone)}`;
}

export function formatPrice(minor: number) {
  return formatMoney(minor, EVENT_CURRENCY);
}
