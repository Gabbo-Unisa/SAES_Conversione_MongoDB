import { randomUUID } from 'node:crypto';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import {
  LIVE_RESERVATION_STATES,
  MAX_ORDER_TOTAL_MINOR,
  realtimeInvalidation,
  type ReservedSeat,
} from '@eventflow/event-contracts';
import { enqueue } from '@eventflow/mongo';
import { ApiError, parseInput } from '@eventflow/service-runtime';
import { uuidParam } from '../access';
import {
  collections,
  seatKey,
  type Collections,
  type ReservationDocument,
  type SaleDocument,
} from '../collections';
import {
  agreedFacts,
  assertStillConfirmed,
  categoryPeriod,
  categoryState,
  saleState,
} from '../sales/state';
import { choiceHash, nearbySeats, reserveInput, ticketCount } from './choice';
import { release, releaseOverdue } from './release';
import { isOverdue, reservationView } from './state';
import { answering } from './transaction';

export type ReservationRules = { minutes: number; maxTickets: number };

type Choice = {
  seatId: string;
  sectorName: string;
  row: number;
  number: number;
  categoryId: string;
};

/**
 * Prenotare biglietti (UC-ACQ-01, UC-ACQ-02). Controllo della disponibilità e riserva avvengono in
 * un'unica transazione: se due clienti vogliono lo stesso posto, MongoDB lascia passare una sola
 * delle due scritture e ripete l'altra, che a quel punto trova il posto già riservato.
 */
export class Reserve {
  private readonly c: Collections;
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly rules: ReservationRules,
  ) {
    this.c = collections(db);
  }

  async run(buyerSubject: string, keyInput: unknown, body: unknown) {
    const requestKey = uuidParam(keyInput);
    const input = parseInput(reserveInput, body);
    const { maxTickets } = this.rules;
    if (ticketCount(input) > maxTickets)
      throw new ApiError(
        422,
        'TOO_MANY_TICKETS',
        `Puoi prenotare al massimo ${maxTickets} biglietti alla volta, contando tutte le categorie.`,
      );
    const requestHash = choiceHash(input);
    return answering(this.client, async (session) => {
      const now = new Date();
      // Richiesta ripetuta: torna la prenotazione già fatta.
      const previous = await this.c.reservations.findOne({ buyerSubject, requestKey }, { session });
      const sale = await this.c.sales.findOne({ _id: input.eventId }, { session });
      if (previous) {
        if (previous.requestHash !== requestHash)
          throw new ApiError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Questa richiesta è già stata usata per un’altra scelta.',
          );
        return reservationView(previous, sale, now);
      }
      if (!sale) throw new ApiError(404, 'NOT_FOUND', 'Vendita non trovata.');
      await this.requireNoOther(session, buyerSubject, sale._id, now);
      if (saleState(sale, now) !== 'OPEN')
        throw new ApiError(
          409,
          'SALES_NOT_OPEN',
          'Al momento non si possono fare nuove prenotazioni.',
        );
      assertStillConfirmed(sale, input.event);
      const chosen =
        'seatIds' in input
          ? await this.requestedSeats(session, sale, input.seatIds, now)
          : await this.seatsByCategory(session, sale, input.tickets, now);
      const request = { buyerSubject, requestKey, requestHash };
      return this.save(session, sale, chosen, request, input.totalMinor, now);
    });
  }

  /** UC-ACQ-01, 1b e 1c: una sola prenotazione in corso per cliente ed evento. */
  private async requireNoOther(
    session: ClientSession,
    buyerSubject: string,
    eventId: string,
    now: Date,
  ) {
    const other = await this.c.reservations.findOne(
      { eventId, buyerSubject, state: { $in: [...LIVE_RESERVATION_STATES] } },
      { session },
    );
    if (!other) return;
    if (isOverdue(other, now)) {
      await release(this.db, session, other, 'SCADUTA', now);
      return;
    }
    if (other.state === 'IN_PAGAMENTO')
      throw new ApiError(
        409,
        'PAYMENT_IN_PROGRESS',
        'Hai già un pagamento in corso per questo evento: aspetta il suo esito.',
      );
    throw new ApiError(
      409,
      'ACTIVE_RESERVATION',
      'Hai già una prenotazione attiva per questo evento.',
    );
  }

  /** Posti scelti sulla mappa: o tutti, o nessuno. */
  private async requestedSeats(
    session: ClientSession,
    sale: SaleDocument,
    seatIds: string[],
    now: Date,
  ): Promise<Choice[]> {
    const seats = await this.c.seats
      .find({ _id: { $in: seatIds.map((id) => seatKey(sale._id, id)) } }, { session })
      .toArray();
    if (seats.length !== seatIds.length)
      throw new ApiError(422, 'INVALID_SEATS', 'I posti non appartengono a questo evento.');
    const holders = seats.flatMap((s) =>
      s.state === 'RISERVATO' && s.reservationId ? [s.reservationId] : [],
    );
    const released = holders.length
      ? await releaseOverdue(this.db, session, { _id: { $in: holders } }, now)
      : [];
    const taken = seats.filter(
      ({ state, reservationId }) =>
        state !== 'LIBERO' && !(reservationId && released.includes(reservationId)),
    );
    if (taken.length)
      throw new ApiError(
        409,
        'SEATS_UNAVAILABLE',
        taken.length === 1
          ? 'Uno dei posti scelti non è più disponibile. Aggiorna la scelta.'
          : `${taken.length} dei posti scelti non sono più disponibili. Aggiorna la scelta.`,
        { seatIds: taken.map(({ seatId }) => seatId).sort() },
      );
    return seats;
  }

  /** Quantità per categoria: i posti li sceglie il sistema, vicini se possibile. */
  private async seatsByCategory(
    session: ClientSession,
    sale: SaleDocument,
    tickets: { categoryId: string; quantity: number }[],
    now: Date,
  ) {
    const chosen: Choice[] = [];
    for (const { categoryId, quantity } of tickets) {
      const category = sale.categories.find(({ id }) => id === categoryId);
      if (!category)
        throw new ApiError(
          422,
          'INVALID_CATEGORY',
          'La categoria di biglietto non appartiene a questo evento.',
        );
      let free = await this.freeSeats(session, sale._id, categoryId);
      // Prima di dire «esauriti» si recuperano i posti delle prenotazioni già fuori tempo.
      if (
        free.length < quantity &&
        (
          await releaseOverdue(
            this.db,
            session,
            { eventId: sale._id, 'items.categoryId': categoryId },
            now,
          )
        ).length
      )
        free = await this.freeSeats(session, sale._id, categoryId);
      if (free.length < quantity)
        throw new ApiError(
          409,
          'TICKETS_UNAVAILABLE',
          free.length
            ? `Biglietti «${category.name}» ancora disponibili: ${free.length}.`
            : `I biglietti «${category.name}» sono esauriti.`,
        );
      chosen.push(...nearbySeats(free, quantity));
    }
    return chosen;
  }

  private freeSeats(session: ClientSession, eventId: string, categoryId: string) {
    return this.c.seats
      .find({ eventId, categoryId, state: 'LIBERO' }, { session, batchSize: 5000 })
      .project<Choice>({ _id: 0, seatId: 1, sectorName: 1, row: 1, number: 1, categoryId: 1 })
      .sort({ sectorName: 1, row: 1, number: 1 })
      .toArray();
  }

  private async save(
    session: ClientSession,
    sale: SaleDocument,
    chosen: Choice[],
    request: { buyerSubject: string; requestKey: string; requestHash: string },
    confirmedMinor: number,
    now: Date,
  ) {
    const reservationId = randomUUID();
    const categories = new Map(sale.categories.map((category) => [category.id, category]));
    const categoryOf = ({ categoryId }: { categoryId: string }) => {
      const category = categories.get(categoryId);
      if (!category) throw new Error('Posto con una categoria sconosciuta');
      return category;
    };
    // UC-ACQ-01, 5b: ogni categoria scelta deve essere ancora in vendita.
    const wanted = [...new Set(chosen.map(categoryOf))];
    const closed = wanted.filter((category) => categoryState(sale, category, now) !== 'OPEN');
    if (closed.length)
      throw new ApiError(
        409,
        'CATEGORY_NOT_ON_SALE',
        `In questo momento non sono in vendita i biglietti ${closed.map(({ name }) => `«${name}»`).join(', ')}.`,
      );
    const { modifiedCount } = await this.c.seats.updateMany(
      { _id: { $in: chosen.map(({ seatId }) => seatKey(sale._id, seatId)) }, state: 'LIBERO' },
      { $set: { state: 'RISERVATO', reservationId } },
      { session },
    );
    // Nella transazione i posti non possono cambiare sotto i piedi: se succede, è un errore.
    if (modifiedCount !== chosen.length) throw new Error('I posti sono cambiati durante la scelta');
    const items = chosen
      .map(({ seatId, row, number, sectorName, categoryId }): ReservedSeat => {
        const { name: categoryName, priceMinor } = categoryOf({ categoryId });
        return { seatId, row, number, sectorName, categoryId, categoryName, priceMinor };
      })
      .sort(
        (a, b) => a.sectorName.localeCompare(b.sectorName) || a.row - b.row || a.number - b.number,
      );
    const totalMinor = items.reduce((sum, { priceMinor }) => sum + priceMinor, 0);
    if (totalMinor > MAX_ORDER_TOTAL_MINOR)
      throw new ApiError(
        422,
        'AMOUNT_TOO_HIGH',
        'L’importo supera il massimo per una prenotazione.',
      );
    if (totalMinor !== confirmedMinor)
      throw new ApiError(
        409,
        'PRICE_CHANGED',
        'L’organizzatore ha cambiato i prezzi. Controlla il nuovo totale e conferma di nuovo.',
      );
    const reservation: ReservationDocument = {
      _id: reservationId,
      eventId: sale._id,
      organizerId: sale.organizerId,
      title: sale.title,
      confirmed: agreedFacts(sale),
      ...request,
      state: 'ATTIVA',
      items,
      currency: sale.currency,
      totalMinor,
      createdAt: now,
      // Una prenotazione non dura oltre la chiusura delle vendite.
      expiresAt: new Date(
        Math.min(
          +now + this.rules.minutes * 60_000,
          ...wanted.map((category) => +categoryPeriod(sale, category).salesEndsAt),
        ),
      ),
      payment: null,
      closedAt: null,
      version: 1,
    };
    await this.c.reservations.insertOne(reservation, { session });
    await enqueue(this.db, session, realtimeInvalidation('reservations', sale._id));
    return reservationView(reservation, sale, now);
  }
}
