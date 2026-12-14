import type { Db } from 'mongodb';
import { collections } from '../collections';

/**
 * UC-EVT-02, flusso 3a: chi va avvisato se cambiano data, ora o luogo. Sono i clienti con una
 * prenotazione Attiva, un pagamento in corso o un biglietto acquistato (Convertita), nata prima della
 * modifica: chi ha prenotato dopo ha già visto i dati nuovi. Ognuno compare una volta sola.
 */
export async function eventHolders(db: Db, eventId: string, before: Date, now = new Date()) {
  const rows = await collections(db)
    .reservations.aggregate<{ _id: string }>([
      {
        $match: {
          eventId,
          createdAt: { $lte: before },
          $or: [
            { state: 'ATTIVA', expiresAt: { $gt: now } },
            { state: { $in: ['IN_PAGAMENTO', 'CONVERTITA'] } },
          ],
        },
      },
      { $group: { _id: '$buyerSubject' } },
      { $sort: { _id: 1 } },
    ])
    .toArray();
  return { subjects: rows.map(({ _id }) => _id) };
}
