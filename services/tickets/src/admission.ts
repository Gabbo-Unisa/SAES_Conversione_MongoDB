import type { Schedule } from './collections';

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
