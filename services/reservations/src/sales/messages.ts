import { createHash } from 'node:crypto';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import {
  availabilitySchema,
  message,
  provisionSchema,
  saleChangedSchema,
  saleChangeRefusedSchema,
  saleChangeSchema,
  venueSeatId,
  type EventEnvelope,
  type SaleChangeRefusal,
  type SaleSnapshot,
  type VenueMap,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { enqueue, firstDelivery, runTransaction } from '@eventflow/mongo';
import { collections, type Collections, type SaleDocument } from '../collections';
import { applyChange, saleFields, seatDocument, stockDocuments } from './change';

/** Controlli che il contratto del messaggio non può fare da solo. */
function isConsistent(snapshot: SaleSnapshot) {
  const { seats, timeZone, categories } = snapshot;
  const time = Date.parse;
  const [opening, closing] = [time(snapshot.salesStartsAt), time(snapshot.salesEndsAt)];
  const [start, end] = [time(snapshot.startsAt), time(snapshot.endsAt)];
  if (!(opening < closing && closing <= start && start < end)) return false;
  // Il periodo di una categoria sta dentro quello dell'evento.
  const within = ({ salesStartsAt, salesEndsAt }: (typeof categories)[number]) => {
    const from = salesStartsAt ? time(salesStartsAt) : opening;
    const until = salesEndsAt ? time(salesEndsAt) : closing;
    return opening <= from && from < until && until <= closing;
  };
  if (!categories.every(within)) return false;
  const ids = new Set(categories.map(({ id }) => id));
  if (ids.size !== categories.length) return false;
  if (seats.some(({ categoryId }) => !ids.has(categoryId))) return false;
  if (new Set(seats.map(({ seatId }) => seatId)).size !== seats.length) return false;
  // Il codice del posto deve corrispondere a settore, fila e numero.
  const sector = (seatId: string) => /^([A-Z][A-Z0-9]{0,3})-/.exec(seatId)?.[1];
  if (seats.some((s) => s.seatId !== venueSeatId(sector(s.seatId), s.row, s.number))) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * I comandi di Event: mettere in vendita i posti di un evento pubblicato (UC-EVT-04), sospendere e
 * riprendere le vendite, modificare un evento già in vendita (UC-EVT-02, UC-EVT-03). Ogni messaggio
 * ha effetto una volta sola, e la risposta parte con lui.
 */
export class SaleMessages {
  private readonly c: Collections;
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {
    this.c = collections(db);
  }

  async handle(event: EventEnvelope) {
    if (event.producer !== 'events') throw new PermanentMessageError('Mittente non previsto');
    if (event.eventType === 'vendita.attivazione-richiesta') return this.provision(event);
    if (event.eventType === 'vendita.disponibilita-richiesta') return this.availability(event);
    if (event.eventType === 'vendita.modifica-richiesta') return this.change(event);
    throw new PermanentMessageError('Messaggio non previsto per Reservation');
  }

  private provision(event: EventEnvelope) {
    const parsed = provisionSchema.safeParse(event.data);
    if (!parsed.success || event.aggregateVersion !== 1)
      throw new PermanentMessageError('Dati della vendita non validi');
    const { seats, seatMap } = parsed.data;
    const eventId = event.aggregateId;
    const snapshotHash = createHash('sha256').update(JSON.stringify(parsed.data)).digest('hex');
    const valid = isConsistent(parsed.data);
    return this.once(event, async (session) => {
      const existing = await this.c.sales.findOne({ _id: eventId }, { session });
      const failure = !valid
        ? 'INVALID_SNAPSHOT'
        : existing && existing.snapshotHash !== snapshotHash
          ? 'SNAPSHOT_CONFLICT'
          : null;
      if (!existing && valid) {
        await this.c.sales.insertOne(
          {
            _id: eventId,
            organizerId: parsed.data.organizationId,
            ...saleFields(parsed.data),
            paused: false,
            commandVersion: 0,
            version: event.aggregateVersion,
            snapshotHash,
            createdAt: new Date(),
          },
          { session },
        );
        if (seatMap)
          await this.c.seatMaps.insertOne({ _id: eventId, map: seatMap as VenueMap }, { session });
        if (seats.length)
          await this.c.seats.insertMany(
            seats.map((seat) => seatDocument(eventId, seat)),
            { session },
          );
        const stock = stockDocuments(eventId, parsed.data);
        if (stock.length) await this.c.stock.insertMany(stock, { session });
      }
      return failure
        ? message(
            'reservations',
            'vendita.attivazione-fallita',
            eventId,
            event.aggregateVersion,
            { snapshotHash, code: failure },
            event,
          )
        : message(
            'reservations',
            'vendita.attivata',
            eventId,
            event.aggregateVersion,
            { snapshotHash },
            event,
          );
    });
  }

  private availability(event: EventEnvelope) {
    const parsed = availabilitySchema.safeParse(event.data);
    if (!parsed.success) throw new PermanentMessageError('Comando di sospensione non valido');
    const { commandVersion, paused } = parsed.data;
    return this.once(event, async (session) => {
      const sale = await this.c.sales.findOne({ _id: event.aggregateId }, { session });
      // Il comando può arrivare prima dei posti: si riprova più tardi.
      if (!sale) throw new Error('La vendita non è ancora pronta');
      if (sale.version !== event.aggregateVersion)
        throw new PermanentMessageError('Versione della vendita non valida');
      if (commandVersion === sale.commandVersion && paused !== sale.paused)
        throw new PermanentMessageError('Due comandi diversi con la stessa versione');
      // Ogni comando descrive lo stato completo: uno più nuovo può saltare uno arrivato in ritardo.
      const current =
        commandVersion > sale.commandVersion
          ? { commandVersion, paused }
          : { commandVersion: sale.commandVersion, paused: sale.paused };
      if (commandVersion > sale.commandVersion)
        await this.c.sales.updateOne({ _id: sale._id }, { $set: current }, { session });
      return message(
        'reservations',
        'vendita.disponibilita-cambiata',
        sale._id,
        sale.version,
        current,
        event,
      );
    });
  }

  /**
   * Modifica di un evento in vendita. La risposta dice se è stata applicata o rifiutata: Event la
   * rende visibile solo dopo, così il catalogo non mostra mai una modifica che i posti non permettono.
   */
  private change(event: EventEnvelope) {
    const parsed = saleChangeSchema.safeParse(event.data);
    if (!parsed.success) throw new PermanentMessageError('Modifica della vendita non valida');
    const { changeVersion, ...snapshot } = parsed.data;
    return this.once(event, async (session) => {
      const sale = await this.c.sales.findOne({ _id: event.aggregateId }, { session });
      if (!sale) throw new Error('La vendita non è ancora pronta');
      if (sale.version !== event.aggregateVersion || sale.organizerId !== snapshot.organizationId)
        throw new PermanentMessageError('La modifica riguarda un’altra vendita');
      const refusal = await this.decide(session, sale, snapshot, changeVersion);
      const [type, data] = refusal
        ? [
            'vendita.modifica-rifiutata',
            saleChangeRefusedSchema.parse({ changeVersion, ...refusal }),
          ]
        : ['vendita.modificata', saleChangedSchema.parse({ changeVersion })];
      return message('reservations', type as string, sale._id, sale.version, data, event);
    });
  }

  /**
   * Ogni modifica si decide una volta sola. Se Event ripete la domanda perché la risposta si era
   * persa, riceve la stessa di prima, anche se nel frattempo i posti sono cambiati.
   */
  private async decide(
    session: ClientSession,
    sale: SaleDocument,
    snapshot: SaleSnapshot,
    version: number,
  ): Promise<SaleChangeRefusal | null> {
    const { refusedChange, changeVersion: applied = 0 } = sale;
    if (version === applied) return null;
    if (version === refusedChange?.version) return refusedChange.refusal;
    if (version < Math.max(applied, refusedChange?.version ?? 0))
      throw new PermanentMessageError('Modifica già superata');
    const refusal = isConsistent(snapshot)
      ? await applyChange(this.db, session, sale, snapshot, version, new Date())
      : { code: 'INVALID_SNAPSHOT' as const, seatCount: 0, seats: [], categories: [] };
    if (refusal)
      await this.c.sales.updateOne(
        { _id: sale._id },
        { $set: { refusedChange: { version, refusal } } },
        { session },
      );
    return refusal;
  }

  /** Elabora un messaggio una volta sola e mette in uscita la risposta, nella stessa transazione. */
  private once(event: EventEnvelope, apply: (session: ClientSession) => Promise<EventEnvelope>) {
    return runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, event.eventId))) return;
      await enqueue(this.db, session, await apply(session));
    });
  }
}
