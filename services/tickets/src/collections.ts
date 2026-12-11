import type { Binary, ClientSession, Db } from 'mongodb';

/** L'ingresso registrato con il biglietto (UC-ACS-03): chi, quando e con quale richiesta. */
export type Entry = {
  /** Scelto dal dispositivo dell'addetto: una richiesta ripetuta ha lo stesso requestId. */
  requestId: string;
  at: Date;
  staffCode: string;
  userId: string;
};

/** Un biglietto: Emesso finché entry è null, Utilizzato dopo l'ingresso. */
export type TicketDocument = {
  _id: string;
  orderId: string;
  eventId: string;
  organizerId: string;
  buyerSubject: string;
  seatId: string;
  row: number;
  number: number;
  sectorName: string;
  categoryName: string;
  /** Impronta SHA-256 del codice: il codice in chiaro non si salva mai. */
  qrHash: string;
  qrKeyId: string;
  /** Codice cifrato con AES-256-GCM, per mostrarlo di nuovo al cliente (QR e codice a mano). */
  qrEncrypted: Binary;
  issuedAt: Date;
  entry: Entry | null;
};

export type Schedule = {
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
  city: string;
  address: string;
};

/** Copia locale degli eventi, aggiornata dai messaggi evento.* del servizio Event. */
export type EventDocument = {
  _id: string;
  organizerId: string;
  title: string;
  status: 'BOZZA' | 'PUBBLICATO';
  schedule: Schedule | null;
  version: number;
  updatedAt: Date;
};

/** Copia locale degli addetti, aggiornata dai messaggi addetto.* di Identity. */
export type StaffDocument = {
  _id: string;
  organizerId: string;
  staffCode: string;
  email: string;
  givenName: string;
  familyName: string;
  active: boolean;
  version: number;
  updatedAt: Date;
  /** Scritto da ogni assegnazione: così un'assegnazione e una disattivazione non si incrociano. */
  touchedAt?: Date;
};

/** Un addetto assegnato a un evento (UC-STF-02). L'id è «evento:addetto». */
export type AssignmentDocument = {
  _id: string;
  eventId: string;
  organizerId: string;
  userId: string;
  assignedAt: Date;
  assignedBy: string;
  /** Scritto da ogni ingresso: così un ingresso e una revoca non si incrociano. */
  touchedAt: Date;
};

/** L'email con i biglietti di un ordine (Notification arriverà al passo 6). */
export type DeliveryDocument = {
  _id: string;
  state: 'PENDING' | 'SENT' | 'SKIPPED' | 'DEAD';
  attempts: number;
  nextRunAt: Date;
  lease: string | null;
  traceparent: string | null;
  createdAt: Date;
};

export function collections(db: Db) {
  return {
    tickets: db.collection<TicketDocument>('tickets'),
    events: db.collection<EventDocument>('events'),
    staff: db.collection<StaffDocument>('staff'),
    assignments: db.collection<AssignmentDocument>('assignments'),
    deliveries: db.collection<DeliveryDocument>('deliveries'),
  };
}
export type Collections = ReturnType<typeof collections>;

export const assignmentId = (eventId: string, userId: string) => `${eventId}:${userId}`;

/** Opzioni con la sessione solo se c'è (le letture fuori transazione non ne hanno). */
export const inSession = (session?: ClientSession) => (session ? { session } : {});
