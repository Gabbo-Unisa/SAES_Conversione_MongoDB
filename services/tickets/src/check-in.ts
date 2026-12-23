import { createHash } from 'node:crypto';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import {
  message,
  realtimeInvalidation,
  TICKET_EVENTS,
  type CheckInInput,
  type CheckInResult,
  type TicketVerificationInput,
} from '@eventflow/event-contracts';
import { enqueue, runTransaction } from '@eventflow/mongo';
import { ApiError } from '@eventflow/service-runtime';
import { admissionWindow, isOpen, type AdmissionWindow } from './admission';
import {
  assignmentId,
  collections,
  inSession,
  type Collections,
  type Entry,
  type TicketDocument,
} from './collections';

/** L'addetto che fa la richiesta, come lo descrive il suo token. */
export type StaffActor = { userId: string; organizerId: string };

export type CheckInResponse = {
  result: CheckInResult;
  /** true se è la risposta originale di una richiesta ripetuta (UC-ACS-03, flusso 1b). */
  recovered: boolean;
  checkedAt: string;
  /** Orari dei varchi, quando sono chiusi (WINDOW_CLOSED). */
  window: { opensAt: string; closesAt: string } | null;
  /** Categoria e posto, senza dati di chi ha comprato (VALID e ADMITTED). */
  ticket: {
    categoryName: string;
    sectorName: string;
    row: number;
    number: number;
    unnumbered?: true;
  } | null;
  /** Data, ora e codice dell'addetto dell'ingresso (ADMITTED e ALREADY_USED). */
  entry: { at: string; staffCode: string } | null;
};

type Outcome = { response: CheckInResponse } | { ticket: TicketDocument };

export const credentialHash = (credential: string) =>
  createHash('sha256').update(credential).digest('hex');

export const notAssigned = () =>
  new ApiError(
    403,
    'NOT_ASSIGNED',
    'Non sei assegnato a questo evento, oppure l’evento non è più aperto allo staff. Torna all’elenco dei tuoi eventi.',
  );

function reply(
  result: CheckInResult,
  now: Date,
  details: Partial<Pick<CheckInResponse, 'window' | 'ticket' | 'entry' | 'recovered'>> = {},
): CheckInResponse {
  return {
    result,
    recovered: details.recovered ?? false,
    checkedAt: now.toISOString(),
    window: details.window ?? null,
    ticket: details.ticket ?? null,
    entry: details.entry ?? null,
  };
}

const ticketView = (ticket: TicketDocument) => ({
  categoryName: ticket.categoryName,
  sectorName: ticket.sectorName,
  row: ticket.row,
  number: ticket.number,
  ...(ticket.unnumbered ? { unnumbered: true as const } : {}),
});
const entryView = (entry: Entry) => ({ at: entry.at.toISOString(), staffCode: entry.staffCode });
const windowView = (window: AdmissionWindow) => ({
  opensAt: window.opensAt.toISOString(),
  closesAt: window.closesAt.toISOString(),
});

/**
 * Verifica dei biglietti (UC-ACS-02) e registrazione degli ingressi (UC-ACS-03). I controlli sono
 * sempre gli stessi e nello stesso ordine: assegnazione, finestra di ingresso, biglietto esistente,
 * evento giusto, biglietto non ancora usato.
 */
export class CheckIn {
  private readonly c: Collections;

  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly leadMinutes: number,
  ) {
    this.c = collections(db);
  }

  /** UC-ACS-02: controlla il biglietto senza cambiare nulla. */
  async verify(staff: StaffActor, input: TicketVerificationInput) {
    const now = new Date();
    const code = await this.activeStaffCode(staff);
    const assignment = await this.c.assignments.findOne({
      _id: assignmentId(input.eventId, staff.userId),
      organizerId: staff.organizerId,
    });
    if (!code || !assignment) throw notAssigned();
    const outcome = await this.evaluate(
      staff,
      input.eventId,
      credentialHash(input.credential),
      now,
    );
    if ('response' in outcome) return outcome.response;
    return reply('VALID', now, { ticket: ticketView(outcome.ticket) });
  }

  /**
   * UC-ACS-03: controllo e registrazione dell'ingresso in un'unica transazione. Se due addetti
   * leggono lo stesso biglietto insieme, MongoDB lascia passare una sola delle due scritture e
   * ripete l'altra, che a quel punto trova il biglietto già usato.
   */
  async register(staff: StaffActor, input: CheckInInput) {
    const qrHash = credentialHash(input.credential);
    return runTransaction(this.client, async (session) => {
      const now = new Date();
      // Richiesta ripetuta: se l'ingresso era stato registrato, torna l'esito originale.
      const previous = await this.c.tickets.findOne(
        { 'entry.requestId': input.requestId },
        { session },
      );
      if (previous?.entry) {
        if (
          previous.entry.userId !== staff.userId ||
          previous.eventId !== input.eventId ||
          previous.qrHash !== qrHash
        )
          throw new ApiError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Questa richiesta è già stata usata per un altro biglietto.',
          );
        // Anche il recupero dell'esito vale solo per un addetto attivo e ancora assegnato: chi è stato
        // revocato non legge più i dati dell'evento. La finestra invece non conta: l'ingresso è già
        // avvenuto e si restituisce solo l'esito.
        const stillAssigned = await this.c.assignments.findOne(
          { _id: assignmentId(input.eventId, staff.userId), organizerId: staff.organizerId },
          { session },
        );
        if (!stillAssigned || !(await this.activeStaffCode(staff, session))) throw notAssigned();
        return reply('ADMITTED', now, {
          recovered: true,
          ticket: ticketView(previous),
          entry: entryView(previous.entry),
        });
      }
      const staffCode = await this.activeStaffCode(staff, session);
      // Il controllo dell'assegnazione scrive sull'assegnazione: una revoca nello stesso istante
      // entra in conflitto con l'ingresso, e MongoDB le mette una dopo l'altra.
      const assignment = await this.c.assignments.findOneAndUpdate(
        { _id: assignmentId(input.eventId, staff.userId), organizerId: staff.organizerId },
        { $set: { touchedAt: now } },
        { session },
      );
      if (!staffCode || !assignment) throw notAssigned();
      const outcome = await this.evaluate(staff, input.eventId, qrHash, now, session);
      if ('response' in outcome) return outcome.response;
      const entry: Entry = { requestId: input.requestId, at: now, staffCode, userId: staff.userId };
      const { matchedCount } = await this.c.tickets.updateOne(
        { _id: outcome.ticket._id, entry: null },
        { $set: { entry } },
        { session },
      );
      // Nella transazione il biglietto non può cambiare sotto i piedi: se succede, è un errore.
      if (matchedCount !== 1) throw new Error('Il biglietto è cambiato durante la registrazione');
      // Il cliente vede subito il biglietto «Utilizzato».
      await enqueue(this.db, session, realtimeInvalidation('tickets', outcome.ticket.orderId));
      // Per i cruscotti (Analytics): una volta sola, nella stessa transazione dell'ingresso.
      await enqueue(
        this.db,
        session,
        message('tickets', TICKET_EVENTS.entered, outcome.ticket._id, 1, {
          ticketId: outcome.ticket._id,
          eventId: outcome.ticket.eventId,
          organizerId: outcome.ticket.organizerId,
          customerId: outcome.ticket.buyerSubject,
          enteredAt: now.toISOString(),
        }),
      );
      return reply('ADMITTED', now, {
        ticket: ticketView(outcome.ticket),
        entry: entryView(entry),
      });
    });
  }

  /** Il codice dell'addetto, se è ancora attivo per questo organizzatore. */
  private async activeStaffCode(staff: StaffActor, session?: ClientSession) {
    const member = await this.c.staff.findOne(
      { _id: staff.userId, organizerId: staff.organizerId },
      inSession(session),
    );
    return member?.active ? member.staffCode : null;
  }

  private async evaluate(
    staff: StaffActor,
    eventId: string,
    qrHash: string,
    now: Date,
    session?: ClientSession,
  ): Promise<Outcome> {
    const event = await this.c.events.findOne(
      { _id: eventId, organizerId: staff.organizerId },
      inSession(session),
    );
    // Le bozze non sono visibili allo staff (UC-STF-02).
    if (!event?.schedule || event.status !== 'PUBBLICATO') throw notAssigned();
    const window = admissionWindow(event.schedule, this.leadMinutes);
    if (!isOpen(window, now))
      return { response: reply('WINDOW_CLOSED', now, { window: windowView(window) }) };
    const ticket = await this.c.tickets.findOne({ qrHash }, inSession(session));
    if (!ticket) return { response: reply('INVALID_TICKET', now) };
    // Biglietto di un altro evento: non si dice quale.
    if (ticket.eventId !== eventId) return { response: reply('WRONG_EVENT', now) };
    if (ticket.entry)
      return { response: reply('ALREADY_USED', now, { entry: entryView(ticket.entry) }) };
    return { ticket };
  }
}
