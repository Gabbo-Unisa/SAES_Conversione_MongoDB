import type { ClientSession, Db, MongoClient } from 'mongodb';
import {
  LIVE_RESERVATION_STATES,
  realtimeInvalidation,
  reservationOutcomeSchema,
  reservationPaymentSchema,
  type ConfirmedEvent,
  type ReservationOutcome,
  type ReservationPayment,
} from '@eventflow/event-contracts';
import { enqueue, runTransaction } from '@eventflow/mongo';
import { ApiError } from '@eventflow/service-runtime';
import { collections, type Collections, type ReservationDocument } from '../collections';
import { agreedFacts, assertStillConfirmed } from '../sales/state';
import { changeReservation, changeSeats, release } from './release';
import { isOverdue, reservationView } from './state';
import { answering } from './transaction';

const notFound = () => new ApiError(404, 'NOT_FOUND', 'Prenotazione non trovata.');

/** Tutto quello che succede a una prenotazione dopo la sua creazione. */
export class ReservationLifecycle {
  private readonly c: Collections;
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly paymentWaitSeconds: number,
  ) {
    this.c = collections(db);
  }

  async read(buyerSubject: string, id: string) {
    const reservation = await this.c.reservations.findOne({ _id: id, buyerSubject });
    if (!reservation) throw notFound();
    return this.view(reservation, new Date());
  }

  /** La prenotazione con i dati attuali del suo evento. */
  private async view(reservation: ReservationDocument, now: Date, session?: ClientSession) {
    const sale = await this.c.sales.findOne(
      { _id: reservation.eventId },
      session ? { session } : {},
    );
    return reservationView(reservation, sale, now);
  }

  /** Le prenotazioni in corso del cliente, di tutti gli eventi o di uno solo. */
  async live(buyerSubject: string, eventId?: string) {
    const now = new Date();
    const reservations = await this.c.reservations
      .find({
        buyerSubject,
        ...(eventId ? { eventId } : {}),
        state: { $in: [...LIVE_RESERVATION_STATES] },
      })
      .sort({ createdAt: -1, _id: 1 })
      .toArray();
    const sales = await this.c.sales
      .find({ _id: { $in: [...new Set(reservations.map((item) => item.eventId))] } })
      .toArray();
    const byId = new Map(sales.map((sale) => [sale._id, sale]));
    return {
      items: reservations
        .map((reservation) => reservationView(reservation, byId.get(reservation.eventId), now))
        .filter(({ state }) => state !== 'SCADUTA'),
      serverNow: now.toISOString(),
    };
  }

  /** Il cliente annulla la prenotazione prima di pagare (UC-ACQ-03, flusso 2a). */
  cancel(buyerSubject: string, id: string) {
    return answering(this.client, async (session) => {
      const now = new Date();
      const reservation = await this.c.reservations.findOne({ _id: id, buyerSubject }, { session });
      if (!reservation) throw notFound();
      const { state } = reservation;
      if (state === 'CONVERTITA')
        throw new ApiError(409, 'ALREADY_PURCHASED', 'Questi biglietti sono già stati acquistati.');
      // Già chiusa: la richiesta ripetuta riceve lo stesso risultato.
      if (state === 'SCADUTA' || state === 'ANNULLATA') return this.view(reservation, now, session);
      const overdue = isOverdue(reservation, now);
      if (state === 'IN_PAGAMENTO' && !overdue)
        throw new ApiError(
          409,
          'PAYMENT_IN_PROGRESS',
          'C’è un pagamento in corso: aspetta il suo esito.',
        );
      const closed = overdue ? 'SCADUTA' : 'ANNULLATA';
      return this.view(await release(this.db, session, reservation, closed, now), now, session);
    });
  }

  /**
   * Order avvia il pagamento: da Attiva a In pagamento, con il tempo massimo di attesa. Se la
   * prenotazione è già legata a un ordine restituisce quello: due dispositivi dello stesso cliente
   * non avviano due pagamenti (UC-ACQ-03, eccezioni 3a e 3b). Se data o luogo non sono più quelli
   * confermati dal cliente il pagamento non parte e la prenotazione resta valida (eccezione 4b).
   */
  startPayment(
    id: string,
    orderId: string,
    buyerSubject: string,
    confirmed: ConfirmedEvent,
  ): Promise<ReservationPayment> {
    return answering(this.client, async (session) => {
      const now = new Date();
      const reservation = await this.c.reservations.findOne({ _id: id, buyerSubject }, { session });
      if (!reservation) throw notFound();
      if (reservation.state === 'CONVERTITA') return paymentView(reservation);
      if (reservation.state === 'ANNULLATA')
        throw new ApiError(409, 'RESERVATION_CANCELLED', 'Questa prenotazione è stata annullata.');
      if (reservation.state === 'SCADUTA' || isOverdue(reservation, now))
        throw new ApiError(
          409,
          'RESERVATION_EXPIRED',
          'La prenotazione è scaduta. Scegli di nuovo i biglietti.',
        );
      if (reservation.state === 'IN_PAGAMENTO') return paymentView(reservation);
      const sale = await this.c.sales.findOne({ _id: reservation.eventId }, { session });
      if (!sale) throw new Error('Prenotazione di un evento che non è in vendita');
      assertStillConfirmed(sale, confirmed);
      const deadline = new Date(+now + this.paymentWaitSeconds * 1000);
      const payment = { orderId, startedAt: now, deadline };
      return paymentView(
        await changeReservation(this.db, session, reservation, {
          state: 'IN_PAGAMENTO',
          payment,
          // Quello che il cliente ha appena confermato: se il pagamento è rifiutato non si richiede.
          confirmed: agreedFacts(sale),
        }),
      );
    });
  }

  /**
   * Order comunica l'esito del pagamento. Si può ripetere senza rischi: la prima volta decide, le
   * altre ricevono la stessa risposta.
   */
  settlePayment(id: string, input: ReservationOutcome) {
    return answering(this.client, async (session) => {
      const now = new Date();
      const reservation = await this.c.reservations.findOne({ _id: id }, { session });
      if (!reservation) throw notFound();
      const answer = (state: ReservationDocument['state'], converted = false) =>
        reservationOutcomeSchema.parse({ state, converted });
      const { state, payment } = reservation;
      // L'esito riguarda un pagamento già chiuso: la prenotazione è andata avanti senza di lui.
      if (payment?.orderId !== input.orderId) return answer(state);
      if (state === 'CONVERTITA') return answer(state, true);
      if (state !== 'IN_PAGAMENTO') return answer(state);

      if (input.outcome === 'ACCETTATO' && new Date(input.verifiedAt) <= payment.deadline) {
        await changeReservation(this.db, session, reservation, {
          state: 'CONVERTITA',
          closedAt: now,
        });
        await changeSeats(this.db, session, reservation, 'VENDUTO');
        await enqueue(this.db, session, realtimeInvalidation('reservations', reservation.eventId));
        return answer('CONVERTITA', true);
      }
      // Rifiutato: la prenotazione torna Attiva con la stessa scadenza, se non è già passata.
      const reopens =
        input.outcome === 'RIFIUTATO' &&
        !isOverdue(reservation, now) &&
        reservation.expiresAt > now;
      if (!reopens) {
        await release(this.db, session, reservation, 'SCADUTA', now);
        return answer('SCADUTA');
      }
      await changeReservation(this.db, session, reservation, { state: 'ATTIVA', payment: null });
      return answer('ATTIVA');
    });
  }

  /** Il Timer ha trovato la prenotazione fuori tempo: si ricontrolla nella transazione. */
  expire(id: string) {
    return runTransaction(this.client, async (session) => {
      const now = new Date();
      const reservation = await this.c.reservations.findOne({ _id: id }, { session });
      if (reservation && isOverdue(reservation, now))
        await release(this.db, session, reservation, 'SCADUTA', now);
    });
  }
}

function paymentView(reservation: ReservationDocument): ReservationPayment {
  return reservationPaymentSchema.parse({
    reservationId: reservation._id,
    eventId: reservation.eventId,
    organizerId: reservation.organizerId,
    buyerSubject: reservation.buyerSubject,
    title: reservation.title,
    state: reservation.state,
    orderId: reservation.payment?.orderId,
    deadline: reservation.payment?.deadline.toISOString(),
    currency: reservation.currency,
    totalMinor: reservation.totalMinor,
    items: reservation.items,
  });
}
