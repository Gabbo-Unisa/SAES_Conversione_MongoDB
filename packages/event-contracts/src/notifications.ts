import { z } from 'zod';

/** Messaggi pubblicati da Notification. */
export const NOTIFICATION_EVENTS = { alerts: 'avvisi.esito' } as const;

/** Com'è andato l'invio degli avvisi di variazione (UC-EVT-02, eccezione 8a). */
export const ALERT_OUTCOMES = ['INVIATO', 'PARZIALE', 'FALLITO'] as const;
export type AlertOutcome = (typeof ALERT_OUTCOMES)[number];

/** L'esito degli avvisi di una modifica: Event lo mostra all'organizzatore. */
export const alertOutcomeSchema = z
  .strictObject({
    eventId: z.uuid(),
    organizerId: z.uuid(),
    /** La modifica a cui si riferisce: il numero che Event le ha dato. */
    changeVersion: z.number().int().positive(),
    outcome: z.enum(ALERT_OUTCOMES),
    /** Clienti da avvisare e avvisi partiti. */
    recipients: z.number().int().min(0),
    sent: z.number().int().min(0),
  })
  .refine((alert) => alert.sent <= alert.recipients, {
    message: 'Non si possono inviare più avvisi dei destinatari.',
  });

/** Chiamata sincrona Notification → Reservation: chi va avvisato di una variazione. */
export const eventHoldersSchema = z.strictObject({
  subjects: z.array(z.string().min(1).max(255)),
});

/** Chiamata sincrona Notification → Identity: le email di un gruppo di account. */
export const USER_CONTACTS_BATCH = 500;
export const userContactsInput = z.strictObject({
  subjects: z.array(z.string().min(1).max(255)).min(1).max(USER_CONTACTS_BATCH),
});
export const userContactsSchema = z.strictObject({
  contacts: z.array(
    z.strictObject({ subject: z.string().min(1).max(255), email: z.string().min(1).max(320) }),
  ),
});
