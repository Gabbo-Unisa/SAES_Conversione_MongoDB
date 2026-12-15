import type { Db } from 'mongodb';
import type { AlertOutcome, EventWhenWhere } from '@eventflow/event-contracts';

/**
 * Un lavoro della coda delle email:
 * - CONFERMA: la conferma d'acquisto di un ordine (l'id è quello dell'ordine);
 * - PREPARA_AVVISI: trovare chi va avvisato di una modifica (id «prepara:modifica»);
 * - AVVISO: l'avviso a un cliente (id «modifica:cliente»).
 */
export type DeliveryDocument = {
  _id: string;
  kind: 'CONFERMA' | 'PREPARA_AVVISI' | 'AVVISO';
  state: 'PENDING' | 'SENT' | 'SKIPPED' | 'DEAD';
  attempts: number;
  nextRunAt: Date;
  lease: string | null;
  traceparent: string | null;
  createdAt: Date;
  /** La modifica a cui appartiene; manca nelle conferme. */
  alertId?: string;
  /** Solo negli avvisi e solo finché sono da spedire: dopo l'invio l'email si cancella. */
  email?: string;
  /** Con un server di posta vero: la copia è già nella casella di prova. */
  copied?: boolean;
};

/** Una modifica di data, ora o luogo di cui avvisare i clienti. L'id è «evento:versione». */
export type AlertDocument = {
  _id: string;
  eventId: string;
  organizerId: string;
  title: string;
  changeVersion: number;
  previous: EventWhenWhere;
  current: EventWhenWhere;
  changedAt: Date;
  /** Clienti da avvisare: null finché non si sa. */
  recipients: number | null;
  sent: number;
  failed: number;
  /** null finché gli invii sono in corso. */
  outcome: AlertOutcome | null;
};

/** Lavori da fare una volta sola all'installazione: un documento per ognuno già fatto. */
export type BackfillDocument = { _id: string; doneAt: Date; count: number };

export function collections(db: Db) {
  return {
    deliveries: db.collection<DeliveryDocument>('deliveries'),
    alerts: db.collection<AlertDocument>('alerts'),
    backfills: db.collection<BackfillDocument>('backfills'),
  };
}
export type Collections = ReturnType<typeof collections>;

export const newJob = (
  id: string,
  kind: DeliveryDocument['kind'],
  traceparent: string | null,
  extra: Pick<DeliveryDocument, 'alertId' | 'email'> = {},
): DeliveryDocument => {
  const now = new Date();
  return {
    _id: id,
    kind,
    state: 'PENDING',
    attempts: 0,
    nextRunAt: now,
    lease: null,
    traceparent,
    createdAt: now,
    ...extra,
  };
};
