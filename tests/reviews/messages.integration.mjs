/**
 * Review riceve solo le date degli eventi e gli ingressi, e ogni messaggio ha effetto una volta
 * sola, anche se arriva due volte o fuori ordine.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { message } from '../../packages/event-contracts/dist/index.js';
import { PermanentMessageError } from '../../packages/messaging/dist/index.js';
import { reviewsService } from '../helpers/reviews-service.mjs';

let service;
before(async () => {
  service = await reviewsService();
});
after(() => service?.close());

test('le bozze non entrano; un evento pubblicato sì, con le sue date', async () => {
  const id = randomUUID();
  await service.messages.handle(
    service.eventMessage({ id, status: 'BOZZA', type: 'evento.creato' }),
  );
  assert.equal(await service.data.events.countDocuments({ _id: id }), 0);
  await service.messages.handle(service.eventMessage({ id, version: 2 }));
  const stored = await service.data.events.findOne({ _id: id });
  assert.equal(stored.title, 'Concerto d’estate');
  assert.ok(stored.endsAt > stored.startsAt);
});

test('un messaggio ripetuto o più vecchio non cambia nulla; uno più nuovo aggiorna la data', async () => {
  const id = randomUUID();
  const startsAt = new Date(Date.now() + 48 * 3_600_000).toISOString();
  const first = service.eventMessage({ id, startsAt, version: 2, title: 'Prima' });
  await service.messages.handle(first);
  await service.messages.handle(first);
  await service.messages.handle(
    service.eventMessage({ id, startsAt, version: 1, title: 'Vecchio' }),
  );
  assert.equal((await service.data.events.findOne({ _id: id })).title, 'Prima');
  // L'organizzatore sposta l'evento nel passato lontano: ora è Concluso.
  await service.messages.handle(
    service.eventMessage({
      id,
      version: 3,
      type: 'evento.modificato',
      startsAt: '2020-01-01T10:00:00.000Z',
    }),
  );
  const stored = await service.data.events.findOne({ _id: id });
  assert.equal(stored.version, 3);
  assert.equal(stored.startsAt.toISOString(), '2020-01-01T10:00:00.000Z');
});

test('lo stesso ingresso arrivato due volte vale uno; due biglietti dello stesso cliente restano due', async () => {
  const event = await service.published();
  const entry = service.entered(event, 'cliente-i');
  await service.messages.handle(entry);
  await service.messages.handle(entry);
  await service.messages.handle(
    message('tickets', 'ingresso.registrato', entry.aggregateId, 1, { ...entry.data }),
  );
  await service.attended(event, 'cliente-i');
  assert.equal(await service.data.attendances.countDocuments({ eventId: event.id }), 2);
});

test('messaggi non previsti o non validi sono scartati senza ritentare', async () => {
  const event = await service.published();
  const entry = service.entered(event, 'cliente-j');
  // Con campi in più, o con il cliente scritto male.
  for (const data of [
    { ...entry.data, extra: 1 },
    { ...entry.data, customerId: '' },
  ])
    await assert.rejects(
      service.messages.handle(
        message('tickets', 'ingresso.registrato', entry.aggregateId, 1, data),
      ),
      PermanentMessageError,
    );
  // Un messaggio del formato di prima (senza il cliente) è accettato ma non ha effetto: Analytics lo
  // conta come sempre, Review non può sapere di chi è il biglietto.
  const { customerId, ...withoutCustomer } = entry.data;
  assert.ok(customerId);
  await service.messages.handle(
    message('tickets', 'ingresso.registrato', entry.aggregateId, 1, withoutCustomer),
  );
  assert.equal(await service.data.attendances.countDocuments({ eventId: event.id }), 0);
  // Review non si occupa di ordini, pagamenti o prenotazioni.
  for (const [producer, type] of [
    ['orders', 'ordine.completato'],
    ['orders', 'ordine.pagato'],
    ['payments', 'pagamento.esito'],
    ['reservations', 'prenotazione.scaduta'],
  ])
    await assert.rejects(
      service.messages.handle(message(producer, type, randomUUID(), 1, {})),
      PermanentMessageError,
      type,
    );
  // Un evento con un id diverso da quello del messaggio.
  const wrong = service.eventMessage();
  await assert.rejects(
    service.messages.handle({ ...wrong, aggregateId: randomUUID() }),
    PermanentMessageError,
  );
});
