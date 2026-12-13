import type { Binary, Db } from 'mongodb';
import type { OrderCancelReason, OrderState, ReservedSeat } from '@eventflow/event-contracts';

/** Nome, cognome ed email di chi compra, ognuno cifrato con il suo contesto (vedi contact.ts). */
export type SealedContact = {
  email: Binary | null;
  firstName: Binary | null;
  lastName: Binary | null;
};

/**
 * Un ordine: nasce «In attesa di pagamento» all'avvio del pagamento, con la copia dei dati della
 * prenotazione, e diventa Pagato e poi Completato, oppure Annullato.
 */
export type OrderDocument = {
  _id: string;
  reservationId: string;
  eventId: string;
  organizerId: string;
  title: string;
  buyerSubject: string;
  contact: SealedContact;
  /** Chiave scelta dal browser: una richiesta ripetuta ritrova lo stesso ordine. */
  requestKey: string;
  items: ReservedSeat[];
  currency: 'EUR';
  totalMinor: number;
  state: OrderState;
  createdAt: Date;
  /** Tempo massimo di attesa dell'esito del pagamento. */
  paymentDeadline: Date;
  /** Payment ha aperto il tentativo: da qui in poi decide il suo esito. */
  paymentStarted: boolean;
  payment: {
    attemptId: string;
    provider: 'fake' | 'stripe';
    providerPaymentId: string;
    verifiedAt: Date;
  } | null;
  /** Aliquota alla conferma del pagamento, commissione e ricavo netto: poi non cambiano più. */
  commission: { basisPoints: number; commissionMinor: number; netMinor: number } | null;
  paidAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  cancelReason: OrderCancelReason | null;
  version: number;
};

/**
 * Un pagamento riuscito troppo tardi: l'ordine era già annullato e non si riapre (UC-ACQ-03,
 * eccezione 6c). Si registra per la verifica; il rimborso automatico è escluso dalla traccia.
 */
export type LatePaymentDocument = {
  /** L'id del tentativo di pagamento: lo stesso esito si registra una volta sola. */
  _id: string;
  orderId: string;
  eventId: string;
  organizerId: string;
  provider: 'fake' | 'stripe';
  providerPaymentId: string;
  amountMinor: number;
  currency: 'EUR';
  verifiedAt: Date;
  recordedAt: Date;
};

/**
 * Una voce dello storico della commissione (UC-ADM-03). Si aggiungono soltanto: l'ultima è
 * l'aliquota in vigore, e nessuna si modifica o si cancella.
 */
export type CommissionRateDocument = {
  /** 1 per l'aliquota iniziale, poi 2, 3… Due modifiche insieme non possono avere lo stesso numero. */
  _id: number;
  basisPoints: number;
  previousBasisPoints: number | null;
  /** L'amministratore che l'ha decisa; null per l'aliquota iniziale. */
  changedBy: { id: string; name: string } | null;
  at: Date;
};

/** Lavori da fare una volta sola all'installazione: un documento per ognuno già fatto. */
export type BackfillDocument = { _id: string; doneAt: Date; count: number };

export function collections(db: Db) {
  return {
    orders: db.collection<OrderDocument>('orders'),
    commissionRates: db.collection<CommissionRateDocument>('commission_rates'),
    latePayments: db.collection<LatePaymentDocument>('late_payments'),
    backfills: db.collection<BackfillDocument>('backfills'),
  };
}
export type Collections = ReturnType<typeof collections>;
