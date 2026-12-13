import { LIVE_QUERY_RECHECK_INTERVAL_MS, type Schemas } from '@eventflow/api-client';

const UNRESOLVED_PAYMENT_POLL_INTERVAL_MS = 3_000;
const FINAL_STATES: readonly Schemas['PaymentStatus']['state'][] = [
  'ACCETTATO',
  'RIFIUTATO',
  'CHIUSO',
  'DA_VERIFICARE',
];

export function paymentPolling(
  payment: Pick<Schemas['PaymentStatus'], 'canPay' | 'state'> | null | undefined,
  orderState: Schemas['Order']['state'],
  live: boolean,
  failed = false,
) {
  if (failed) return UNRESOLVED_PAYMENT_POLL_INTERVAL_MS;
  if (orderState !== 'IN_ATTESA')
    // Dopo un annullamento il pagamento può ancora riuscire: si guarda finché non è definitivo.
    return payment && !FINAL_STATES.includes(payment.state)
      ? UNRESOLVED_PAYMENT_POLL_INTERVAL_MS
      : false;
  // Una connessione aperta non prova che l'ultimo cambiamento sia già arrivato.
  return live && payment?.canPay
    ? LIVE_QUERY_RECHECK_INTERVAL_MS
    : UNRESOLVED_PAYMENT_POLL_INTERVAL_MS;
}
