import { z } from 'zod';

/**
 * Messaggi pubblicati da Identity (UC-ADM-01, UC-STF-01). Le chiavi seguono la convenzione del
 * gruppo: <entità>.<evento>, in italiano. Event usa quelli degli organizzatori, per mostrarne la
 * denominazione; Ticket quelli degli addetti, per le assegnazioni agli eventi e gli ingressi.
 */
export const IDENTITY_EVENTS = {
  organizerRegistered: 'organizzatore.registrato',
  organizerUpdated: 'organizzatore.modificato',
  staffCreated: 'addetto.creato',
  staffUpdated: 'addetto.modificato',
  staffDeactivated: 'addetto.disattivato',
  staffReactivated: 'addetto.riattivato',
} as const;

export const identityEventTypes = Object.values(IDENTITY_EVENTS);

/** I messaggi sugli organizzatori: registrato, modificato. */
export const organizerEventTypes = [
  IDENTITY_EVENTS.organizerRegistered,
  IDENTITY_EVENTS.organizerUpdated,
];

/** I messaggi sugli addetti: creato, modificato, disattivato, riattivato. */
export const staffEventTypes = [
  IDENTITY_EVENTS.staffCreated,
  IDENTITY_EVENTS.staffUpdated,
  IDENTITY_EVENTS.staffDeactivated,
  IDENTITY_EVENTS.staffReactivated,
];

const name = z.string().trim().min(1).max(100);
const email = z.email().max(254);
/** Id degli account di Identity (ObjectId di MongoDB, in esadecimale). */
/** Il soggetto (sub) dei token dell'account: in Identity è un ObjectId esadecimale. */
const accountId = z.string().regex(/^[\w:-]{1,128}$/);
/** Codice dell'addetto: univoco, non cambia mai (UC-STF-01). */
export const staffCodeSchema = z.string().regex(/^ADD-[A-Z2-9]{6}$/);

export const organizerRegisteredSchema = z.strictObject({
  organizerId: z.uuid(),
  name,
  contactEmail: email,
  manager: z.strictObject({ userId: accountId, email, givenName: name, familyName: name }),
});

export const organizerUpdatedSchema = z.strictObject({
  organizerId: z.uuid(),
  name,
  contactEmail: email,
});

/**
 * Stato completo dell'addetto: ogni messaggio porta tutti i dati, e la versione (aggregateVersion)
 * dice quale è il più recente se due messaggi arrivano in ordine diverso.
 */
export const staffMemberSchema = z.strictObject({
  organizerId: z.uuid(),
  userId: accountId,
  staffCode: staffCodeSchema,
  email,
  givenName: name,
  familyName: name,
  active: z.boolean(),
});

export type OrganizerRegistered = z.infer<typeof organizerRegisteredSchema>;
export type OrganizerUpdated = z.infer<typeof organizerUpdatedSchema>;
export type StaffMember = z.infer<typeof staffMemberSchema>;
