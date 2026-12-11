import { DISPLAY_LOCALE } from '@eventflow/ui/format';

/** Data e ora di un istante nel fuso orario dell'evento (la traccia lo chiede per i varchi). */
export function formatInZone(instant: string, timeZone: string) {
  return new Date(instant).toLocaleString(DISPLAY_LOCALE, {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeInZone(instant: string, timeZone: string) {
  return new Date(instant).toLocaleTimeString(DISPLAY_LOCALE, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  });
}
