import { createHash } from 'node:crypto';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import {
  availabilitySchema,
  message,
  provisionSchema,
  venueSeatId,
  type EventEnvelope,
  type VenueMap,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { enqueue, firstDelivery, runTransaction } from '@eventflow/mongo';
import type { z } from 'zod';
import { collections, seatKey, type Collections, type TicketCategory } from '../collections';

type Snapshot = z.infer<typeof provisionSchema>;

/** Ogni categoria deve avere un solo nome e un solo prezzo; altrimenti null. */
function categoriesOf(seats: Snapshot['seats']) {
  const categories = new Map<string, TicketCategory>();
  for (const { categoryId: id, categoryName: name, priceMinor } of seats) {
    const known = categories.get(id);
    if (!known) categories.set(id, { id, name, priceMinor });
    else if (known.name !== name || known.priceMinor !== priceMinor) return null;
  }
  return [...categories.values()];
}

/** Controlli che il contratto del messaggio non può fare da solo. */
function isConsistent(snapshot: Snapshot) {
  const { seats, timeZone } = snapshot;
  const [opening, closing, start, end] = [
    snapshot.salesStartsAt,
    snapshot.salesEndsAt,
    snapshot.startsAt,
    snapshot.endsAt,
  ].map((value) => Date.parse(value)) as [number, number, number, number];
  if (!(opening < closing && closing <= start && start < end)) return false;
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
 * riprendere le vendite. Ogni messaggio ha effetto una volta sola, e la risposta parte con lui.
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
    if (event.eventType === 'SaleProvisionRequested.v1') return this.provision(event);
    if (event.eventType === 'SaleAvailabilityRequested.v1') return this.availability(event);
    throw new PermanentMessageError('Messaggio non previsto per Reservation');
  }

  private provision(event: EventEnvelope) {
    const parsed = provisionSchema.safeParse(event.data);
    if (!parsed.success || event.aggregateVersion !== 1)
      throw new PermanentMessageError('Dati della vendita non validi');
    const { seats, seatMap, organizationId, ...sale } = parsed.data;
    const eventId = event.aggregateId;
    const snapshotHash = createHash('sha256').update(JSON.stringify(parsed.data)).digest('hex');
    const categories = isConsistent(parsed.data) ? categoriesOf(seats) : null;
    return this.once(event, async (session) => {
      const existing = await this.c.sales.findOne({ _id: eventId }, { session });
      const failure = !categories
        ? 'INVALID_SNAPSHOT'
        : existing && existing.snapshotHash !== snapshotHash
          ? 'SNAPSHOT_CONFLICT'
          : null;
      if (!existing && categories) {
        await this.c.sales.insertOne(
          {
            _id: eventId,
            organizerId: organizationId,
            title: sale.title,
            currency: sale.currency,
            timeZone: sale.timeZone,
            startsAt: new Date(sale.startsAt),
            endsAt: new Date(sale.endsAt),
            salesStartsAt: new Date(sale.salesStartsAt),
            salesEndsAt: new Date(sale.salesEndsAt),
            categories,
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
        await this.c.seats.insertMany(
          seats.map(({ seatId, row, number, sectorName, categoryId }) => ({
            _id: seatKey(eventId, seatId),
            eventId,
            seatId,
            sectorName: sectorName ?? '',
            row,
            number,
            categoryId,
            state: 'LIBERO' as const,
            reservationId: null,
          })),
          { session },
        );
      }
      return failure
        ? message(
            'reservations',
            'SaleProvisionFailed.v1',
            eventId,
            event.aggregateVersion,
            { snapshotHash, code: failure },
            event,
          )
        : message(
            'reservations',
            'SaleProvisioned.v1',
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
        'SaleAvailabilityChanged.v1',
        sale._id,
        sale.version,
        current,
        event,
      );
    });
  }

  /** Elabora un messaggio una volta sola e mette in uscita la risposta, nella stessa transazione. */
  private once(event: EventEnvelope, apply: (session: ClientSession) => Promise<EventEnvelope>) {
    return runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, event.eventId))) return;
      await enqueue(this.db, session, await apply(session));
    });
  }
}
