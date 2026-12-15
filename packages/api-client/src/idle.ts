/**
 * Da quanto tempo l'utente non tocca la pagina (UC-ACC-02: la sessione scade dopo un periodo di
 * inattività). Gli aggiornamenti automatici delle pagine aperte non sono attività dell'utente: il
 * client dice al server quanto è passato dall'ultimo gesto vero (tocco, clic, tasto, scorrimento),
 * e il server conta come attività solo le richieste fatte subito dopo un gesto.
 */
export const IDLE_HEADER = 'x-saes-idle-ms';
const USER_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll'] as const;

type Listener = Pick<EventTarget, 'addEventListener'>;

export function createIdleTracker(target: Listener, now: () => number = Date.now) {
  let last = now();
  for (const name of USER_EVENTS)
    target.addEventListener(
      name,
      () => {
        last = now();
      },
      { capture: true, passive: true },
    );
  return { idleMilliseconds: () => Math.max(0, Math.round(now() - last)) };
}

let tracker: ReturnType<typeof createIdleTracker> | undefined;
/** Quanto tempo è passato dall'ultimo gesto dell'utente; null fuori dal browser (nessun gesto). */
export function idleMilliseconds(): number | null {
  if (typeof window === 'undefined') return null;
  tracker ??= createIdleTracker(window);
  return tracker.idleMilliseconds();
}
