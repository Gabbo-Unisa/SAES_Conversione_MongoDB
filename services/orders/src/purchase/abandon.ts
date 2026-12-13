import type { Db, MongoClient } from 'mongodb';
import { runTransaction } from '@eventflow/mongo';
import { collections, type OrderDocument } from '../collections';
import type { ReservationsClient } from './clients';
import { markCancelled } from './transitions';

/**
 * Chiude un ordine In attesa che non avrà un pagamento. Prima decide Reservation, con una chiamata
 * ripetibile: se i posti risultano già venduti a questo ordine, l'esito positivo è in arrivo e sarà
 * lui a concluderlo.
 */
export async function abandon(
  db: Db,
  client: MongoClient,
  reservations: ReservationsClient,
  order: Pick<OrderDocument, '_id' | 'reservationId'>,
) {
  const { converted } = await reservations.settle(order.reservationId, {
    outcome: 'RIFIUTATO',
    orderId: order._id,
  });
  return runTransaction(client, async (session) => {
    const current = await collections(db).orders.findOne({ _id: order._id }, { session });
    if (!current) throw new Error('Ordine sparito');
    if (converted || current.state !== 'IN_ATTESA') return current;
    const reason = current.paymentStarted ? 'TEMPO_SCADUTO' : 'PAGAMENTO_NON_AVVIATO';
    return markCancelled(db, session, current, reason, new Date());
  });
}
