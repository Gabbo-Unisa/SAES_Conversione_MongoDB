/**
 * Passo 6b: la copia una tantum della coda di Ticket in quella di Notification, e il segno sugli
 * ordini già completati. Nessuna email ancora da spedire va persa, nessuna già gestita si ripete.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { backfillNotification } from '../../scripts/notification-backfill.mjs';
import { NotificationMessages } from '../../services/notification/dist/messages.js';
import { applyMongoSchema } from '../../services/notification/dist/mongo-schema.js';
import { MongoMailQueue } from '../../services/notification/dist/queue.js';
import { mongoDatabase } from '../helpers/mongo-database.mjs';
import { completedOrder } from '../helpers/notification-messages.mjs';

/** Un invio come lo scriveva Ticket. */
const delivery = (state, attempts, lease = null) => ({
  _id: randomUUID(),
  state,
  attempts,
  nextRunAt: new Date(Date.now() + 120_000),
  lease,
  traceparent: null,
  createdAt: new Date(Date.now() - 600_000),
});

test('copia le email di Ticket una volta sola: le sospese partono, le altre no', async () => {
  const tickets = await mongoDatabase('tickets', async () => {});
  const orders = await mongoDatabase('orders', async () => {});
  const notification = await mongoDatabase('notification', applyMongoSchema);
  try {
    const waiting = delivery('PENDING', 2, randomUUID());
    const rows = [waiting, delivery('SENT', 1), delivery('SKIPPED', 1), delivery('DEAD', 4)];
    await tickets.db.collection('deliveries').insertMany(rows);
    // Un ordine importato dal vecchio sistema, senza email in Ticket; uno ancora solo pagato; e
    // quello dell'email sospesa, già completato.
    const imported = randomUUID();
    const paid = randomUUID();
    await orders.db.collection('orders').insertMany([
      { _id: imported, state: 'COMPLETATO' },
      { _id: paid, state: 'PAGATO' },
      { _id: waiting._id, state: 'COMPLETATO' },
    ]);
    const databases = { tickets: tickets.db, orders: orders.db, notification: notification.db };
    assert.deepEqual(await backfillNotification(databases), { count: 4, pending: 1, handled: 1 });
    // La seconda volta (ogni avvio successivo) non fa nulla, anche se Ticket avesse altro.
    await tickets.db.collection('deliveries').insertOne(delivery('PENDING', 0));
    assert.equal(await backfillNotification(databases), null);

    const jobs = notification.db.collection('deliveries');
    assert.equal(await jobs.countDocuments(), 5);
    const copied = await jobs.findOne({ _id: waiting._id });
    assert.deepEqual(
      [copied.kind, copied.state, copied.attempts, copied.lease],
      ['CONFERMA', 'PENDING', 0, null],
    );
    // Il sorgente non si tocca.
    assert.equal(await tickets.db.collection('deliveries').countDocuments(), 5);

    // Order ripete ordine.completato per i vecchi ordini: nessuna email in più.
    const messages = new NotificationMessages(notification.db, notification.client);
    await messages.handle(completedOrder({ orderId: rows[1]._id }));
    await messages.handle(completedOrder({ orderId: imported }));
    assert.equal(await jobs.countDocuments(), 5);

    // Solo quella sospesa parte.
    const queue = new MongoMailQueue(notification.db, notification.client);
    const job = await queue.claim();
    assert.equal(job.id, waiting._id);
    await queue.settle(job, 'SENT');
    assert.equal(await queue.claim(), undefined);

    // L'ordine non ancora completato avrà la sua conferma quando lo sarà.
    await messages.handle(completedOrder({ orderId: paid }));
    assert.equal((await queue.claim()).id, paid);
  } finally {
    await notification.close();
    await orders.close();
    await tickets.close();
  }
});
