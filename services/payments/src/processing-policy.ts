/** Per quanto tempo un tentativo resta a chi lo sta controllando, se poi non si fa più vivo. */
export const PROCESSING_LEASE_MS = 60_000;

const RECHECK_INTERVAL_MS = 15_000;
const RETRY_INITIAL_DELAY_MS = 1_000;
const RETRY_MAX_DELAY_MS = 60_000;
/**
 * Entro questo tempo dall'apertura il provider deve aver creato il pagamento: altrimenti il
 * tentativo si chiude come non avviato e il cliente può riprovare (QA-DSP-03).
 */
const PROVIDER_START_MAX_MS = 8_000;
/** Un tentativo rimasto in coda oltre quel tempo ha comunque una breve occasione. */
const PROVIDER_START_LAST_TRY_MS = 1_000;
/** Stripe ricorda una richiesta ripetuta per 24 ore: dopo, ripeterla creerebbe un doppione. */
const PROVIDER_RESEND_MAX_AGE_MS = 23 * 60 * 60 * 1_000;

/** Dopo un errore si riprova sempre più tardi, fino a una volta al minuto. Non si rinuncia mai. */
export function retryAt(failures: number, now = Date.now()) {
  return new Date(
    now + Math.min(RETRY_MAX_DELAY_MS, RETRY_INITIAL_DELAY_MS * 2 ** Math.min(failures, 10)),
  );
}

/** Prossimo controllo di un pagamento aperto: al più tardi alla scadenza, per chiuderlo. */
export function recheckAt(deadline: Date, now = Date.now()) {
  const next = now + RECHECK_INTERVAL_MS;
  return new Date(+deadline > now ? Math.min(next, +deadline) : next);
}

export const resendWindowExpired = (createdAt: Date, now = Date.now()) =>
  now - +createdAt >= PROVIDER_RESEND_MAX_AGE_MS;

/** Quanto si può ancora aspettare il provider per creare il pagamento, contata anche la coda. */
export const startTimeLeft = (createdAt: Date, now = Date.now()) =>
  Math.max(PROVIDER_START_LAST_TRY_MS, PROVIDER_START_MAX_MS - (now - +createdAt));

/** Il prossimo tentativo di creare il pagamento arriverebbe oltre il tempo per avviarlo. */
export const startWindowExpired = (createdAt: Date, nextTry: Date) =>
  +nextTry - +createdAt >= PROVIDER_START_MAX_MS;
