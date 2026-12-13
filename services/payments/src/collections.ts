import type { Db } from 'mongodb';

/** Stati di un tentativo di pagamento. Gli ultimi quattro sono definitivi. */
export const ATTEMPT_STATES = [
  // Il provider non ha ancora confermato di aver aperto il pagamento.
  'IN_PREPARAZIONE',
  // Il cliente può pagare.
  'DA_PAGARE',
  // Il provider ha ricevuto il pagamento ma non sa ancora come finirà.
  'IN_ELABORAZIONE',
  'ACCETTATO',
  'RIFIUTATO',
  // L'ordine è stato annullato, o è passato il tempo massimo: il pagamento non si può più fare.
  'CHIUSO',
  // Quello che dice il provider non corrisponde al tentativo: serve una persona.
  'DA_VERIFICARE',
] as const;
export type AttemptState = (typeof ATTEMPT_STATES)[number];
export const OPEN_ATTEMPT_STATES: AttemptState[] = [
  'IN_PREPARAZIONE',
  'DA_PAGARE',
  'IN_ELABORAZIONE',
];

/** Il tentativo di pagamento di un ordine: uno solo per ordine. */
export type AttemptDocument = {
  _id: string;
  orderId: string;
  buyerSubject: string;
  amountMinor: number;
  currency: 'EUR';
  /** Tempo massimo di attesa dell'esito, deciso da Reservation. */
  deadline: Date;
  provider: 'fake' | 'stripe';
  providerPaymentId: string | null;
  state: AttemptState;
  reviewCode: string | null;
  /** L'ordine è stato annullato: il pagamento va chiuso anche presso il provider. */
  closeRequested: boolean;
  /** Quando ricontrollare il tentativo; mentre qualcuno ci lavora, fino a quando è suo. */
  nextRunAt: Date;
  lease: string | null;
  failures: number;
  traceparent: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Un documento per ordine, scritto sia da chi apre il pagamento sia da chi annulla l'ordine: così
 * le due cose nello stesso momento si mettono una dopo l'altra, e di un ordine annullato non resta
 * mai un pagamento aperto.
 */
export type OrderGateDocument = { _id: string; closed: boolean; updatedAt: Date };

/** Una notifica firmata del provider: solo gli identificativi, mai dati di carte. */
export type WebhookDocument = {
  _id: string;
  objectId: string;
  type: string;
  receivedAt: Date;
  processedAt: Date | null;
  reviewCode: string | null;
  nextRunAt: Date;
  failures: number;
  traceparent: string | null;
};

/** Un pagamento del provider simulato. */
export type FakePaymentDocument = {
  _id: string;
  attemptId: string;
  orderId: string;
  amountMinor: number;
  currency: string;
  status: 'requires_action' | 'processing' | 'succeeded' | 'declined' | 'cancelled';
  /** Solo per l'elaborazione lunga: quando finisce. */
  settlesAt?: Date;
};

/** Lavori da fare una volta sola all'installazione: un documento per ognuno già fatto. */
export type BackfillDocument = { _id: string; doneAt: Date; count: number };

export function collections(db: Db) {
  return {
    attempts: db.collection<AttemptDocument>('attempts'),
    orders: db.collection<OrderGateDocument>('orders'),
    webhooks: db.collection<WebhookDocument>('webhooks'),
    fakePayments: db.collection<FakePaymentDocument>('fake_payments'),
    backfills: db.collection<BackfillDocument>('backfills'),
  };
}
export type Collections = ReturnType<typeof collections>;
