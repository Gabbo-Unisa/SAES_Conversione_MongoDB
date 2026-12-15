import { randomUUID } from 'node:crypto';
import type { Db, MongoClient } from 'mongodb';
import { z } from 'zod';
import {
  confirmedEventSchema,
  paymentMethodSchema,
  type PaymentMethod,
  type ReservationPayment,
} from '@eventflow/event-contracts';
import { runTransaction } from '@eventflow/mongo';
import { ApiError, parseInput, type UserIdentity } from '@eventflow/service-runtime';
import { uuidInput, uuidParam } from '../access';
import { collections, type Collections, type OrderDocument } from '../collections';
import type { ContactVault } from '../contact';
import type { PaymentsClient, ReservationsClient } from './clients';
import { abandon } from './abandon';
import { markCancelled } from './transitions';

const startInput = z.strictObject({
  reservationId: uuidInput,
  /** Data e luogo che il cliente ha appena confermato (UC-ACQ-03, passi 3 e 4). */
  event: confirmedEventSchema,
  /** Il metodo di pagamento scelto per questo tentativo (UC-ACQ-03, passo 2). */
  method: paymentMethodSchema.optional(),
});

/**
 * Si può pagare fino a poco prima che Reservation liberi i posti. In questo margine Payment chiude
 * il pagamento presso il provider, e un esito dell'ultimo momento ha il tempo di arrivare: così
 * nessuno paga per posti che non ha più.
 */
const PAYMENT_CLOSING_MARGIN_MS = 15_000;

/**
 * Avviare il pagamento di una prenotazione (UC-ACQ-03, passi 3-5). Order fa la regia: prima blocca
 * la prenotazione (Reservation), poi salva l'ordine, poi apre il pagamento (Payment).
 *
 * Ogni passo si può ripetere: se la richiesta si interrompe a metà, la stessa richiesta rifatta
 * riprende da dove si era fermata. Se nessuno la rifà, la prenotazione scade da sola.
 */
export class StartPurchase {
  private readonly c: Collections;
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly reservations: ReservationsClient,
    private readonly payments: PaymentsClient,
    private readonly contacts: ContactVault,
  ) {
    this.c = collections(db);
  }

  async run(user: UserIdentity, keyInput: unknown, body: unknown): Promise<OrderDocument> {
    const requestKey = uuidParam(keyInput);
    const { reservationId, event, method } = parseInput(startInput, body);
    const known = await this.c.orders.findOne({ buyerSubject: user.subject, requestKey });
    if (known && known.reservationId !== reservationId)
      throw new ApiError(
        409,
        'IDEMPOTENCY_CONFLICT',
        'Questa richiesta è già stata usata per un’altra prenotazione.',
      );
    if (known && (known.state !== 'IN_ATTESA' || known.paymentStarted)) return known;

    // Reservation lega la prenotazione a un solo ordine: se ce n'è già uno, risponde con quello.
    const payment = await this.reservations.startPayment(
      reservationId,
      known?._id ?? randomUUID(),
      user.subject,
      event,
    );
    const order = await this.save(payment, user, requestKey);
    if (order.state === 'ANNULLATO') {
      // Richiesta rimasta indietro: l'ordine era già chiuso, quindi la prenotazione si libera.
      await this.reservations.settle(reservationId, { outcome: 'RIFIUTATO', orderId: order._id });
      return order;
    }
    if (order.state !== 'IN_ATTESA' || order.paymentStarted) return order;
    return this.openPayment(order, method);
  }

  /** Salva l'ordine con la copia dei dati della prenotazione, oppure ritrova quello già salvato. */
  private save(payment: ReservationPayment, user: UserIdentity, requestKey: string) {
    const order: OrderDocument = {
      _id: payment.orderId,
      reservationId: payment.reservationId,
      eventId: payment.eventId,
      organizerId: payment.organizerId,
      title: payment.title,
      buyerSubject: payment.buyerSubject,
      contact: this.contacts.seal(payment.orderId, user),
      requestKey,
      items: payment.items,
      currency: payment.currency,
      totalMinor: payment.totalMinor,
      state: 'IN_ATTESA',
      createdAt: new Date(),
      paymentDeadline: new Date(Date.parse(payment.deadline) - PAYMENT_CLOSING_MARGIN_MS),
      paymentStarted: false,
      payment: null,
      commission: null,
      paidAt: null,
      completedAt: null,
      cancelledAt: null,
      cancelReason: null,
      version: 1,
    };
    return runTransaction(this.client, async (session) => {
      const existing = await this.c.orders.findOne({ _id: order._id }, { session });
      if (existing) return existing;
      // Un altro ordine in attesa per la stessa prenotazione è rimasto indietro: Reservation l'ha
      // già lasciato (pagamento rifiutato), altrimenti avrebbe risposto con quello.
      const previous = await this.c.orders.findOne(
        { reservationId: order.reservationId, state: 'IN_ATTESA' },
        { session },
      );
      if (previous)
        await markCancelled(
          this.db,
          session,
          previous,
          previous.paymentStarted ? 'PAGAMENTO_RIFIUTATO' : 'PAGAMENTO_NON_AVVIATO',
          new Date(),
        );
      await this.c.orders.insertOne(order, { session });
      return order;
    });
  }

  private async openPayment(order: OrderDocument, method?: PaymentMethod) {
    try {
      await this.payments.start({
        orderId: order._id,
        buyerSubject: order.buyerSubject,
        amountMinor: order.totalMinor,
        currency: order.currency,
        deadline: order.paymentDeadline.toISOString(),
        ...(method ? { method } : {}),
      });
    } catch (error) {
      const current = await this.giveUp(order);
      // Un rifiuto motivato (per esempio un importo troppo basso) si ripeterebbe uguale: il cliente
      // deve leggerne il motivo.
      if (error instanceof ApiError && error.getStatus() === 422) throw error;
      return current;
    }
    const started = await this.c.orders.findOneAndUpdate(
      { _id: order._id, state: 'IN_ATTESA' },
      { $set: { paymentStarted: true } },
      { returnDocument: 'after' },
    );
    if (started) return started;
    // Nel frattempo l'ordine è andato avanti. Se è stato annullato, la prenotazione si libera.
    const current = await this.read(order._id);
    if (current.state === 'ANNULLATO')
      await this.reservations.settle(order.reservationId, {
        outcome: 'RIFIUTATO',
        orderId: order._id,
      });
    return current;
  }

  /**
   * Il pagamento non è partito (UC-ACQ-03, eccezione 6b): la prenotazione torna Attiva e l'ordine
   * si annulla, così il cliente può riprovare finché la prenotazione vale.
   */
  private async giveUp(order: OrderDocument) {
    const current = await this.read(order._id);
    // Una richiesta uguale, partita insieme a questa, è riuscita dove questa ha fallito.
    if (current.state !== 'IN_ATTESA' || current.paymentStarted) return current;
    return abandon(this.db, this.client, this.reservations, current);
  }

  private async read(id: string) {
    const order = await this.c.orders.findOne({ _id: id });
    if (!order) throw new Error('Ordine sparito');
    return order;
  }
}
