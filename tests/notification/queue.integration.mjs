/**
 * Notification (passo 6b): coda delle email, conferme d'acquisto (UC-ACQ-03, 9a) e avvisi di
 * variazione (UC-EVT-02, 3a e 8a), su un database MongoDB temporaneo. Chi va avvisato e l'invio
 * delle email qui sono finti.
 * Si lancia con: docker compose run --rm test-notification
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { alertOutcomeSchema } from '../../packages/event-contracts/dist/index.js';
import { PermanentMessageError } from '../../packages/messaging/dist/index.js';
import { mailDelivery } from '../../packages/service-runtime/dist/index.js';
import { Deliver } from '../../services/notification/dist/deliver.js';
import { NotificationMessages } from '../../services/notification/dist/messages.js';
import { applyMongoSchema } from '../../services/notification/dist/mongo-schema.js';
import { changeEmail } from '../../services/notification/dist/emails.js';
import { MongoMailQueue, PREPARE_DELAYS_MS } from '../../services/notification/dist/queue.js';
import { mongoDatabase } from '../helpers/mongo-database.mjs';
import { before, completedOrder, movedEvent } from '../helpers/notification-messages.mjs';

const emailOf = (subject) => `${subject}@eventflow.test`;
const subjectsOf = (count) => Array.from({ length: count }, (_, i) => `cliente-${i}`);

/** Notification con destinatari e posta finti, su un database suo. */
async function notification({ holders = [], withoutAccount = [], refused = () => false } = {}) {
  const fixture = await mongoDatabase('notification', applyMongoSchema);
  const { db, client } = fixture;
  const sent = [];
  const recipients = {
    orderEmail: async (orderId) => emailOf(orderId),
    holders: async (...args) => (typeof holders === 'function' ? holders(...args) : holders),
    contacts: async (subjects) =>
      subjects
        .filter((subject) => !withoutAccount.includes(subject))
        .map((subject) => ({ subject, email: emailOf(subject) })),
  };
  const mail = {
    async send(id, to, subject, text) {
      if (refused(to)) throw new Error('Casella non raggiungibile');
      sent.push({ id, to, subject, text });
      return 'SENT';
    },
  };
  const queue = new MongoMailQueue(db, client);
  const delivery = new Deliver(db, client, queue, recipients, mail, 'http://sito.test');
  const messages = new NotificationMessages(db, client);
  const jobs = db.collection('deliveries');

  /** Come il MailWorker: prende un invio, lo esegue e lo chiude, finché ce ne sono. */
  async function drain() {
    for (;;) {
      const job = await queue.claim();
      if (!job) return;
      const result = await delivery.send(job.id).catch(() => undefined);
      await queue.settle(job, result);
    }
  }
  /** Fa come se le attese tra un tentativo e l'altro fossero passate. */
  const later = () =>
    jobs.updateMany({ state: 'PENDING' }, { $set: { nextRunAt: new Date(Date.now() - 1000) } });
  async function exhaust() {
    // Il numero più alto di tentativi è quello della preparazione degli avvisi.
    for (let attempt = 0; attempt <= PREPARE_DELAYS_MS.length; attempt++) {
      await drain();
      await later();
    }
  }
  const outcomes = async () =>
    (await db.collection('outbox').find({ 'envelope.eventType': 'avvisi.esito' }).toArray()).map(
      ({ envelope }) => envelope,
    );
  return { ...fixture, sent, queue, delivery, messages, jobs, drain, later, exhaust, outcomes };
}

async function using(options, run) {
  const service = await notification(options);
  try {
    await run(service);
  } finally {
    await service.close();
  }
}

test('la conferma d’acquisto si mette in coda una volta sola e si spedisce', () =>
  using({}, async ({ messages, jobs, drain, sent }) => {
    const orderId = randomUUID();
    const completed = completedOrder({ orderId });
    await messages.handle(completed);
    await messages.handle(completed);
    // Lo stesso ordine con un altro messaggio non manda una seconda email.
    await messages.handle(completedOrder({ orderId }));
    assert.equal(await jobs.countDocuments(), 1);

    for (const wrong of [
      { ...completed, eventId: randomUUID(), aggregateId: randomUUID() },
      { ...completed, eventId: randomUUID(), eventType: 'ordine.pagato' },
      { ...completed, eventId: randomUUID(), producer: 'payments' },
    ])
      await assert.rejects(
        Promise.resolve().then(() => messages.handle(wrong)),
        PermanentMessageError,
      );

    await drain();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, emailOf(orderId));
    assert.match(sent[0].text, new RegExp(`http://sito\\.test/orders/${orderId}`));
    assert.equal((await jobs.findOne({ _id: orderId })).state, 'SENT');
  }));

test('coda: un invio alla volta, attese crescenti, DEAD dopo l’ultimo tentativo', () =>
  using({}, async ({ messages, queue, jobs }) => {
    const orderId = randomUUID();
    await messages.handle(completedOrder({ orderId }));
    // Più copie di Notification chiedono un invio insieme: lo prende una sola.
    const claimed = (await Promise.all(Array.from({ length: 5 }, () => queue.claim()))).filter(
      Boolean,
    );
    assert.equal(claimed.length, 1);
    const [job] = claimed;
    assert.deepEqual([job.id, job.attempts], [orderId, 1]);

    // Invio fallito: si riprova dopo l'attesa prevista, non prima.
    await queue.settle(job);
    const retry = await jobs.findOne({ _id: orderId });
    assert.deepEqual([retry.state, retry.lease], ['PENDING', null]);
    assert.ok(retry.nextRunAt.getTime() > Date.now() + mailDelivery.retryDelaysMs[0] / 2);
    assert.equal(await queue.claim(), undefined);
    // Chiudere con una presa in carico vecchia non cambia nulla.
    await queue.settle({ ...job, lease: randomUUID() }, 'SENT');
    assert.equal((await jobs.findOne({ _id: orderId })).state, 'PENDING');

    // Tentativi finiti: l'invio diventa DEAD e non si prende più.
    await jobs.updateOne(
      { _id: orderId },
      { $set: { attempts: mailDelivery.maxAttempts, nextRunAt: new Date(Date.now() - 1000) } },
    );
    assert.equal(await queue.claim(), undefined);
    assert.equal((await jobs.findOne({ _id: orderId })).state, 'DEAD');
  }));

test('avvisi: un’email per cliente, e l’esito parziale pubblicato una volta sola', () =>
  using(
    { holders: ['anna', 'bruno', 'carla'], withoutAccount: ['carla'] },
    async ({ messages, jobs, drain, sent, outcomes }) => {
      const eventId = randomUUID();
      const organizerId = randomUUID();
      const moved = movedEvent({ eventId, organizerId });
      await messages.handle(moved);
      await messages.handle(moved);
      // La stessa modifica annunciata di nuovo (un altro messaggio) non si avvisa due volte.
      await messages.handle(movedEvent({ eventId, organizerId }));
      assert.equal(await jobs.countDocuments(), 1);
      await drain();

      assert.deepEqual(sent.map(({ to }) => to).sort(), [emailOf('anna'), emailOf('bruno')]);
      const [{ subject, text }] = sent;
      assert.equal(subject, 'Cambiamenti per «Concerto d’estate»');
      assert.match(text, /adesso: Arena del Mare, Lungomare Trieste 1, Salerno/);
      assert.match(text, /prima: Teatro Verdi, Piazza Matteo Luciani 1, Salerno/);
      // La data non è cambiata: non si scrive.
      assert.doesNotMatch(text, /Data e ora/);
      assert.match(text, new RegExp(`/events/${eventId}`));
      // Dopo l'invio l'indirizzo del cliente non resta scritto.
      assert.equal(await jobs.countDocuments({ email: { $exists: true } }), 0);

      const published = await outcomes();
      assert.equal(published.length, 1);
      assert.deepEqual(
        [published[0].producer, published[0].aggregateId],
        ['notification', eventId],
      );
      assert.deepEqual(alertOutcomeSchema.parse(published[0].data), {
        eventId,
        organizerId,
        changeVersion: 1,
        outcome: 'PARZIALE',
        recipients: 3,
        sent: 2,
      });
    },
  ));

test('avvisi: nessuno da avvisare è un successo', () =>
  using({}, async ({ messages, drain, sent, outcomes }) => {
    await messages.handle(movedEvent());
    await drain();
    assert.equal(sent.length, 0);
    const [{ data }] = await outcomes();
    assert.deepEqual([data.outcome, data.recipients, data.sent], ['INVIATO', 0, 0]);
  }));

test('avvisi: se non parte nessuna email l’esito è FALLITO, dopo tutti i tentativi', () =>
  using(
    { holders: ['anna', 'bruno'], refused: () => true },
    async ({ messages, drain, exhaust, jobs, outcomes }) => {
      await messages.handle(movedEvent());
      await drain();
      assert.equal((await outcomes()).length, 0, 'si sta ancora riprovando');
      await exhaust();
      const [{ data }, ...others] = await outcomes();
      assert.equal(others.length, 0);
      assert.deepEqual([data.outcome, data.recipients, data.sent], ['FALLITO', 2, 0]);
      assert.equal(await jobs.countDocuments({ state: 'DEAD' }), 2);
      assert.equal(await jobs.countDocuments({ email: { $exists: true } }), 0);
    },
  ));

test('avvisi: se non si riesce a sapere chi avvisare l’esito è FALLITO', () =>
  using(
    {
      holders: () => {
        throw new Error('Reservation non risponde');
      },
    },
    async ({ messages, exhaust, outcomes }) => {
      await messages.handle(movedEvent());
      await exhaust();
      const [{ data }, ...others] = await outcomes();
      assert.equal(others.length, 0);
      assert.deepEqual([data.outcome, data.recipients, data.sent], ['FALLITO', 0, 0]);
    },
  ));

test('avvisi: più copie insieme contano bene e chiudono la modifica una volta sola', () =>
  using({ holders: subjectsOf(30) }, async ({ messages, drain, sent, outcomes }) => {
    await messages.handle(movedEvent());
    // La prima copia prepara gli avvisi, poi in cinque li spediscono.
    await drain();
    await Promise.all(Array.from({ length: 5 }, drain));
    assert.equal(sent.length, 30);
    assert.equal(new Set(sent.map(({ id }) => id)).size, 30);
    const [{ data }, ...others] = await outcomes();
    assert.equal(others.length, 0);
    assert.deepEqual([data.outcome, data.recipients, data.sent], ['INVIATO', 30, 30]);
  }));

test('non si avvisa per le bozze né per le modifiche senza data, ora o luogo nuovi', () =>
  using({ holders: ['anna'] }, async ({ messages, jobs }) => {
    await messages.handle(movedEvent({ change: null }));
    await messages.handle(movedEvent({ status: 'BOZZA' }));
    assert.equal(await jobs.countDocuments(), 0);
  }));

const arena = { ...before, venueName: 'Arena del Mare', address: 'Lungomare Trieste 1' };
const porto = { ...before, venueName: 'Sala del Porto', address: 'Via del Molo 1' };

test('avvisi superati: chi parte in ritardo porta comunque i dati più recenti', () =>
  using({ holders: ['anna'] }, async ({ messages, drain, sent }) => {
    const eventId = randomUUID();
    const organizerId = randomUUID();
    const change = (version, previous, current) =>
      movedEvent({ eventId, organizerId, version, change: { version, previous, current } });
    // Il primo avviso non è ancora partito quando arriva la seconda modifica.
    await messages.handle(change(1, before, arena));
    await messages.handle(change(2, arena, porto));
    await drain();
    assert.equal(sent.length, 2);
    for (const { text } of sent) {
      assert.match(text, /adesso: Sala del Porto/);
      assert.doesNotMatch(text, /adesso: Arena del Mare/);
    }
  }));

test('due modifiche che si annullano: l’avviso in ritardo riporta i dati validi', () => {
  const { text } = changeEmail('http://sito.test', {
    title: 'Concerto',
    eventId: randomUUID(),
    previous: before,
    current: before,
  });
  assert.match(text, /tornati come prima/);
  assert.match(text, /Teatro Verdi/);
});

test('avvisi: un guasto di qualche minuto non fa perdere gli avvisi', () => {
  let calls = 0;
  return using(
    {
      holders: () => {
        // Più guasti di quanti ne sopporta l'invio di una singola email.
        if (++calls <= mailDelivery.maxAttempts) throw new Error('Reservation non risponde');
        return ['anna'];
      },
    },
    async ({ messages, exhaust, sent, outcomes }) => {
      await messages.handle(movedEvent());
      await exhaust();
      assert.equal(sent.length, 1);
      const [{ data }] = await outcomes();
      assert.equal(data.outcome, 'INVIATO');
    },
  );
});

test('avvisi: se la copia si ferma dopo averli preparati, l’esito resta quello degli invii', () =>
  using({ holders: ['anna', 'bruno'] }, async (service) => {
    const { messages, queue, delivery, jobs, later, drain, outcomes } = service;
    await messages.handle(movedEvent());
    const job = await queue.claim();
    await jobs.updateOne({ _id: job.id }, { $set: { attempts: PREPARE_DELAYS_MS.length + 1 } });
    // Gli avvisi sono in coda, ma la copia si ferma prima di chiudere la preparazione.
    await delivery.send(job.id);
    await later();
    await drain();
    assert.equal((await jobs.findOne({ _id: job.id })).state, 'DEAD');
    const [{ data }, ...others] = await outcomes();
    assert.equal(others.length, 0);
    assert.deepEqual([data.outcome, data.recipients, data.sent], ['INVIATO', 2, 2]);
  }));
