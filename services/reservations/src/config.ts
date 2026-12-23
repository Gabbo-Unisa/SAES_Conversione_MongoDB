import { z } from 'zod';
import {
  DEFAULT_TICKETS_PER_RESERVATION,
  TICKETS_PER_RESERVATION_LIMIT,
} from '@eventflow/event-contracts';
import { messageNamespaceSchema, workloadConfig } from '@eventflow/service-runtime';

/** Parametri di sistema della traccia, con i valori iniziali. */
export const DEFAULT_RESERVATION_MINUTES = 10;
export const DEFAULT_PAYMENT_WAIT_SECONDS = 600;

export function readReservationsConfig(env: NodeJS.ProcessEnv) {
  return z
    .object({
      ...workloadConfig,
      RESERVATIONS_MONGODB_URL: z.string().startsWith('mongodb'),
      IDENTITY_ISSUER: z.url(),
      AMQP_URL: z.url().startsWith('amqp'),
      MESSAGE_NAMESPACE: messageNamespaceSchema,
      // Durata di una prenotazione.
      RESERVATION_MINUTES: z.coerce
        .number()
        .int()
        .min(1)
        .max(60)
        .default(DEFAULT_RESERVATION_MINUTES),
      // Biglietti per prenotazione, contando tutte le categorie.
      MAX_TICKETS_PER_RESERVATION: z.coerce
        .number()
        .int()
        .min(1)
        .max(TICKETS_PER_RESERVATION_LIMIT)
        .default(DEFAULT_TICKETS_PER_RESERVATION),
      // Attesa massima dell'esito del pagamento, dal passaggio a «In pagamento».
      PAYMENT_WAIT_SECONDS: z.coerce
        .number()
        .int()
        .min(30)
        .max(1800)
        .default(DEFAULT_PAYMENT_WAIT_SECONDS),
    })
    .parse(env);
}
export type ReservationsConfig = ReturnType<typeof readReservationsConfig>;
