import type { ClientSession, Db, MongoClient } from 'mongodb';
import {
  commissionOf,
  PAYMENT_EVENTS,
  paymentOutcomeSchema,
  RESERVATION_EVENTS,
  reservationExpiredSchema,
  TICKET_EVENTS,
  ticketsIssuedSchema,
  type EventEnvelope,
  type PaymentOutcome,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { firstDelivery, runTransaction } from '@eventflow/mongo';
import { collections, type Collections, type OrderDocument } from './collections';
import type { CommissionRates } from './commission/rates';
import type { ReservationsClient } from './purchase/clients';
import { markCancelled, markCompleted, markPaid } from './purchase/transitions';

/**
 * I messaggi che fanno avanzare un ordine: esito del pagamento (Payment), prenotazione scaduta
 * (Reservation), biglietti pronti (Ticket). Ogni messaggio ha effetto una volta sola.
 */
export class OrderMessages {
  private readonly c: Collections;
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly reservations: ReservationsClient,
    private readonly commission: CommissionRates,
  ) {
    this.c = collections(db);
  }

  async handle(event: EventEnvelope) {
    const from = (producer: EventEnvelope['producer']) => {
      if (event.producer !== producer) throw new PermanentMessageError('Mittente non previsto');
    };
    switch (event.eventType) {
      case PAYMENT_EVENTS.outcome:
        from('payments');
        return this.outcome(event);
      case RESERVATION_EVENTS.expired:
        from('reservations');
        return this.expired(event);
      case TICKET_EVENTS.issued:
        from('tickets');
        return this.issued(event);
      default:
        throw new PermanentMessageError('Messaggio non previsto per Order');
    }
  }

  /**
   * L'esito del pagamento. Prima decide Reservation, con una chiamata ripetibile: solo se i posti
   * sono ancora di questo ordine l'ordine diventa Pagato. Se Reservation non risponde, l'errore
   * rimette il messaggio in coda e si riprova più tardi.
   */
  private async outcome(event: EventEnvelope) {
    const parsed = paymentOutcomeSchema.safeParse(event.data);
    if (!parsed.success || parsed.data.orderId !== event.aggregateId)
      throw new PermanentMessageError('Esito del pagamento non valido');
    const payment = parsed.data;
    const order = await this.c.orders.findOne({ _id: payment.orderId });
    if (
      !order ||
      payment.buyerSubject !== order.buyerSubject ||
      payment.amountMinor !== order.totalMinor ||
      payment.currency !== order.currency
    )
      throw new PermanentMessageError('L’esito non corrisponde a un ordine');

    const accepted = payment.outcome === 'ACCETTATO';
    const { orderId } = payment;
    const converted =
      order.state === 'IN_ATTESA' &&
      (
        await this.reservations.settle(
          order.reservationId,
          accepted
            ? { outcome: 'ACCETTATO', orderId, verifiedAt: payment.verifiedAt }
            : { outcome: 'RIFIUTATO', orderId },
        )
      ).converted;

    await runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, event.eventId))) return;
      const current = await this.c.orders.findOne({ _id: orderId }, { session });
      if (!current) throw new Error('Ordine sparito');
      const now = new Date();
      const { state } = current;
      if (accepted && converted && state === 'IN_ATTESA') {
        // L'aliquota in vigore alla conferma del pagamento resta scritta nell'ordine.
        const verifiedAt = new Date(payment.verifiedAt);
        const { basisPoints } = await this.commission.at(verifiedAt, session);
        return markPaid(
          this.db,
          session,
          current,
          {
            attemptId: payment.attemptId,
            provider: payment.provider,
            providerPaymentId: payment.providerPaymentId,
            verifiedAt,
          },
          commissionOf(current.totalMinor, basisPoints),
          now,
        );
      }
      if (state === 'IN_ATTESA' && !converted)
        await markCancelled(
          this.db,
          session,
          current,
          accepted
            ? 'TEMPO_SCADUTO'
            : payment.notStarted
              ? 'PAGAMENTO_NON_AVVIATO'
              : 'PAGAMENTO_RIFIUTATO',
          now,
        );
      // Pagamento riuscito per un ordine che non si può più consegnare: si registra per la verifica.
      if (accepted && current.payment?.attemptId !== payment.attemptId)
        await this.recordLate(current, payment, now, session);
    });
  }

  private async recordLate(
    order: OrderDocument,
    payment: PaymentOutcome,
    recordedAt: Date,
    session: ClientSession,
  ) {
    const { attemptId: _id, orderId, provider, providerPaymentId } = payment;
    if (await this.c.latePayments.findOne({ _id }, { session })) return;
    await this.c.latePayments.insertOne(
      {
        _id,
        orderId,
        eventId: order.eventId,
        organizerId: order.organizerId,
        provider,
        providerPaymentId,
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        verifiedAt: new Date(payment.verifiedAt),
        recordedAt,
      },
      { session },
    );
  }

  /** UC-ACQ-04, flussi 2b e 2c: la prenotazione è scaduta, l'ordine in attesa si annulla. */
  private async expired(event: EventEnvelope) {
    const parsed = reservationExpiredSchema.safeParse(event.data);
    if (!parsed.success || parsed.data.reservationId !== event.aggregateId)
      throw new PermanentMessageError('Scadenza della prenotazione non valida');
    const { orderId, reservationId } = parsed.data;
    if (!orderId) return;
    await runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, event.eventId))) return;
      const order = await this.c.orders.findOne({ _id: orderId, reservationId }, { session });
      if (order?.state === 'IN_ATTESA')
        await markCancelled(this.db, session, order, 'TEMPO_SCADUTO', new Date());
    });
  }

  /** UC-ACQ-03, passo 8: i biglietti ci sono tutti, l'ordine è Completato. */
  private async issued(event: EventEnvelope) {
    const parsed = ticketsIssuedSchema.safeParse(event.data);
    if (!parsed.success || parsed.data.orderId !== event.aggregateId)
      throw new PermanentMessageError('Emissione dei biglietti non valida');
    const { orderId, ticketCount } = parsed.data;
    await runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, event.eventId))) return;
      const order = await this.c.orders.findOne({ _id: orderId }, { session });
      if (!order || order.items.length !== ticketCount)
        throw new PermanentMessageError('I biglietti non corrispondono all’ordine');
      if (order.state === 'COMPLETATO') return;
      if (order.state !== 'PAGATO')
        throw new PermanentMessageError('Biglietti emessi per un ordine non pagato');
      await markCompleted(this.db, session, order, new Date());
    });
  }
}
