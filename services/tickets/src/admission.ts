import type { EventDocument, Schedule } from './collections';

/**
 * Stato dell'evento. Bozza e Pubblicato li decide il servizio Event; In corso e Concluso si
 * ricavano dall'ora attuale, dall'inizio e dalla fine dell'evento (istanti assoluti, quindi già
 * nel fuso orario del luogo).
 */
export type EventState = 'BOZZA' | 'PUBBLICATO' | 'IN_CORSO' | 'CONCLUSO';

export function eventState(
  event: Pick<EventDocument, 'status' | 'schedule'>,
  now: Date,
): EventState {
  if (event.status === 'BOZZA' || !event.schedule) return 'BOZZA';
  if (now >= event.schedule.endsAt) return 'CONCLUSO';
  if (now >= event.schedule.startsAt) return 'IN_CORSO';
  return 'PUBBLICATO';
}

/**
 * Finestra di ingresso: da leadMinutes prima dell'inizio (incluso) alla fine (esclusa). L'anticipo
 * è un parametro di sistema (ADMISSION_LEAD_MINUTES, valore iniziale 120 minuti).
 */
export function admissionWindow(schedule: Schedule, leadMinutes: number) {
  return {
    opensAt: new Date(schedule.startsAt.getTime() - leadMinutes * 60_000),
    closesAt: schedule.endsAt,
  };
}

export type AdmissionWindow = ReturnType<typeof admissionWindow>;

export const isOpen = (window: AdmissionWindow, now: Date) =>
  now >= window.opensAt && now < window.closesAt;

export const windowView = (window: AdmissionWindow, now: Date) => ({
  opensAt: window.opensAt.toISOString(),
  closesAt: window.closesAt.toISOString(),
  open: isOpen(window, now),
});
