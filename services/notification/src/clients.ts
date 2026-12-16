import { z } from 'zod';
import {
  eventHoldersSchema,
  USER_CONTACTS_BATCH,
  userContactsSchema,
} from '@eventflow/event-contracts';
import { ApiError, CircuitBreaker, ClientCredentials } from '@eventflow/service-runtime';
import type { NotificationConfig } from './config';

const orderContact = z.strictObject({ email: z.string().min(1).max(320).nullable() });
const callTimeoutMs = 10_000;

/** Quello che Notification chiede agli altri servizi per sapere a chi scrivere. */
export interface Recipients {
  /** L'email di chi ha fatto l'ordine (Order). */
  orderEmail(orderId: string): Promise<string | null>;
  /** I clienti da avvisare di una modifica dell'evento (Reservation). */
  holders(eventId: string, before: Date): Promise<string[]>;
  /** Le email dei clienti (Identity). Chi non ha più un account non compare. */
  contacts(subjects: string[]): Promise<{ subject: string; email: string }[]>;
}

/** Chiamate interne, con il token di servizio di Notification. L'API Gateway non le inoltra. */
export class ServiceRecipients implements Recipients {
  private readonly identity: ClientCredentials;
  /**
   * Un circuito per servizio chiamato: se Order, Reservation o Identity non rispondono, le chiamate
   * falliscono subito e il messaggio torna in coda (si ritenta più tardi), invece di aspettare il
   * timeout a ogni tentativo.
   */
  private readonly circuits = {
    orders: new CircuitBreaker('orders'),
    reservations: new CircuitBreaker('reservations'),
    identity: new CircuitBreaker('identity'),
  };

  constructor(private readonly config: NotificationConfig) {
    this.identity = new ClientCredentials(
      config.IDENTITY_ISSUER,
      'eventflow-notification',
      config.NOTIFICATION_CLIENT_SECRET,
    );
  }

  async orderEmail(orderId: string) {
    const url = new URL(`/internal/orders/${orderId}/delivery-context`, this.config.ORDERS_URL);
    return orderContact.parse(await this.call(this.circuits.orders, url)).email;
  }

  async holders(eventId: string, before: Date) {
    const url = new URL(`/internal/events/${eventId}/holders`, this.config.RESERVATIONS_URL);
    url.searchParams.set('before', before.toISOString());
    return eventHoldersSchema.parse(await this.call(this.circuits.reservations, url)).subjects;
  }

  async contacts(subjects: string[]) {
    const url = new URL('/internal/users/contacts', this.config.IDENTITY_URL);
    const found: { subject: string; email: string }[] = [];
    for (let start = 0; start < subjects.length; start += USER_CONTACTS_BATCH) {
      const body = { subjects: subjects.slice(start, start + USER_CONTACTS_BATCH) };
      found.push(
        ...userContactsSchema.parse(await this.call(this.circuits.identity, url, body)).contacts,
      );
    }
    return found;
  }

  private async call(circuit: CircuitBreaker, url: URL, body?: object): Promise<unknown> {
    // Il token si chiede fuori dal circuito: un guasto di Identity non apre quelli degli altri.
    const token = await this.identity.token();
    return circuit.run(async () => {
      const response = await fetch(url, {
        ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
        redirect: 'error',
        signal: AbortSignal.timeout(callTimeoutMs),
        headers: {
          authorization: `Bearer ${token}`,
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
      });
      if (!response.ok) {
        await response.body?.cancel();
        const message = `Destinatari non disponibili (${url.pathname}: ${response.status})`;
        // Un rifiuto 4xx è una risposta valida: non conta come guasto del servizio per il circuito.
        throw response.status < 500
          ? new ApiError(response.status, 'RECIPIENTS_REFUSED', message)
          : new Error(message);
      }
      return response.json();
    });
  }
}
