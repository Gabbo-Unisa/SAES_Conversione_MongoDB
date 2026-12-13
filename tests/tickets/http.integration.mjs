/**
 * Il servizio Ticket intero: i messaggi arrivano da RabbitMQ (evento.*, addetto.*,
 * ordine.pagato) e le richieste passano dalle API, con i token e i ruoli veri. All'avvio la
 * vecchia coda dei rimborsi dei biglietti sparisce.
 * Usa un database MongoDB temporaneo, code RabbitMQ separate e un finto Identity.
 * Si lancia con: docker compose run --rm test-tickets
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { connect } from 'amqplib';
import { message } from '../../packages/event-contracts/dist/index.js';
import { cleanBroker } from '../helpers/broker.mjs';
import { eventually } from '../helpers/eventually.mjs';
import { jsonRequest, testIdentity } from '../helpers/identity.mjs';
import { ticketsService } from '../helpers/tickets-service.mjs';
import {
  paidOrder,
  randomAccountId,
  randomStaffCode,
  schedule,
} from '../helpers/tickets-world.mjs';

test(
  'UC-STF-02 e UC-ACS-01/02/03 attraverso le API del servizio',
  { timeout: 120000 },
  async () => {
    const identity = await testIdentity();
    const namespace = `eventflow-test-${randomUUID()}`;
    let service, connection;
    try {
      connection = await connect(process.env.AMQP_URL);
      // La coda dei rimborsi dei biglietti, come la lasciava il servizio prima del passo 4a.
      const oldQueues = [`${namespace}.ticket-refunds`, `${namespace}.ticket-refunds.retry.5000`];
      const setup = await connection.createChannel();
      await setup.assertExchange(`${namespace}.events`, 'topic', { durable: true });
      for (const queue of oldQueues)
        await setup.assertQueue(queue, { durable: true, arguments: { 'x-queue-type': 'quorum' } });
      await setup.bindQueue(oldQueues[0], `${namespace}.events`, 'OrderRefunded.v1');
      await setup.close();
      const queueExists = async (queue) => {
        // Una coda che non c'è chiude il canale con un errore: per ogni controllo un canale nuovo.
        const probe = await connection.createChannel();
        probe.on('error', () => {});
        try {
          await probe.checkQueue(queue);
          await probe.close();
          return true;
        } catch {
          return false;
        }
      };
      for (const queue of oldQueues) assert.equal(await queueExists(queue), true);

      service = await ticketsService(namespace, {
        IDENTITY_ISSUER: identity.issuer,
        MAIL_DELIVERY_DISABLED: 'true',
      });
      await eventually(() => service.worker.broker.ready, Boolean);
      // All'avvio Ticket cancella la coda dismessa: nessun OrderRefunded.v1 resterà lì per sempre.
      for (const queue of oldQueues) assert.equal(await queueExists(queue), false);
      assert.equal(await queueExists(`${namespace}.tickets`), true);
      const channel = await connection.createConfirmChannel();
      const publish = async (event) => {
        channel.publish(
          `${namespace}.events`,
          event.eventType,
          Buffer.from(JSON.stringify(event)),
          {
            persistent: true,
          },
        );
        await channel.waitForConfirms();
      };

      // Da Event, da Identity e da Order, come nel sito.
      const organizerId = randomUUID();
      const eventId = randomUUID();
      const userId = randomAccountId();
      const staffCode = randomStaffCode();
      const orderId = randomUUID();
      await publish(
        message('events', 'evento.pubblicato', eventId, 1, {
          eventId,
          organizerId,
          title: 'Concerto al porto',
          status: 'PUBBLICATO',
          schedule: schedule(30),
        }),
      );
      await publish(
        message('identity', 'addetto.creato', organizerId, 1, {
          organizerId,
          userId,
          staffCode,
          email: 'addetto@staff.test',
          givenName: 'Franca',
          familyName: 'Esposito',
          active: true,
        }),
      );
      await publish(paidOrder(orderId, { eventId, organizerId, buyerSubject: 'cliente' }));
      const { db } = service;
      await eventually(
        async () =>
          (await db.collection('events').countDocuments({ _id: eventId })) +
          (await db.collection('staff').countDocuments({ _id: userId })) +
          (await db.collection('tickets').countDocuments({ orderId })),
        (found) => found === 3,
      );

      const audience = { aud: 'eventflow-tickets' };
      const manager = await identity.token('gestore', {
        ...audience,
        roles: ['organizer'],
        organizer_id: organizerId,
      });
      const otherManager = await identity.token('altro-gestore', {
        ...audience,
        roles: ['organizer'],
        organizer_id: randomUUID(),
      });
      const staff = await identity.token(userId, {
        ...audience,
        roles: ['staff'],
        organizer_id: organizerId,
        staff_code: staffCode,
      });
      const buyer = await identity.token('cliente', { ...audience, roles: ['customer'] });
      const call = (path, token, method, data) =>
        jsonRequest(service.origin, path, token, method, data);

      // UC-STF-02: solo il gestore del proprio organizzatore.
      const staffPath = `/api/v1/organizations/${organizerId}/events/${eventId}/staff`;
      assert.equal((await call(staffPath)).status, 401);
      assert.equal((await call(staffPath, otherManager)).status, 403);
      assert.equal((await call(staffPath, staff)).status, 403);
      const assigned = await call(`${staffPath}/${userId}`, manager, 'PUT');
      assert.equal(assigned.status, 200);
      assert.deepEqual(
        assigned.body.assigned.map((member) => [member.userId, member.staffCode]),
        [[userId, staffCode]],
      );
      assert.equal((await call(`${staffPath}/non valido`, manager, 'PUT')).status, 422);

      // UC-ACS-01: solo l'addetto.
      assert.equal((await call('/api/v1/check-in/events', buyer)).status, 403);
      assert.equal((await call('/api/v1/check-in/events', manager)).status, 403);
      const listed = await call('/api/v1/check-in/events', staff);
      assert.equal(listed.status, 200);
      assert.deepEqual(
        listed.body.events.map((event) => [event.eventId, event.window.open]),
        [[eventId, true]],
      );
      assert.equal((await call(`/api/v1/check-in/events/${eventId}`, staff)).status, 200);
      assert.equal((await call('/api/v1/check-in/events/123', staff)).status, 422);

      // Il cliente legge il codice del suo biglietto, l'addetto lo verifica e registra l'ingresso.
      const ticketsPath = `/api/v1/orders/${orderId}/tickets`;
      const [ticket] = (await call(ticketsPath, buyer)).body.tickets;
      assert.equal(ticket.status, 'EMESSO');
      assert.equal(ticket.usedAt, null);
      const { code: credential } = (await call(`${ticketsPath}/${ticket.id}/code`, buyer)).body;
      // UC-ACQ-05: elenco, QR e codice sono solo del cliente che ha comprato.
      const another = await identity.token('altro-cliente', { ...audience, roles: ['customer'] });
      for (const path of ['', `/${ticket.id}/code`, `/${ticket.id}/qr`]) {
        assert.equal((await call(`${ticketsPath}${path}`, another)).status, 404, path);
        assert.equal((await call(`${ticketsPath}${path}`)).status, 401, path);
      }
      const verified = await call('/api/v1/check-in/verify', staff, 'POST', {
        eventId,
        credential,
      });
      assert.equal(verified.status, 200);
      assert.equal(verified.body.result, 'VALID');
      const requestId = randomUUID();
      const input = { eventId, credential, requestId };
      const admitted = await call('/api/v1/check-in', staff, 'POST', input);
      assert.equal(admitted.status, 200);
      assert.equal(admitted.body.result, 'ADMITTED');
      assert.equal(admitted.body.entry.staffCode, staffCode);
      const recovered = await call('/api/v1/check-in', staff, 'POST', input);
      assert.equal(recovered.body.result, 'ADMITTED');
      assert.equal(recovered.body.recovered, true);
      assert.deepEqual(recovered.body.entry, admitted.body.entry);
      // Richieste non valide: codice malformato, campi in più (il vecchio organizationId).
      for (const body of [
        { ...input, credential: 'corto' },
        { ...input, organizationId: organizerId },
        { eventId, credential },
      ])
        assert.equal((await call('/api/v1/check-in', staff, 'POST', body)).status, 422);
      assert.equal((await call('/api/v1/check-in', buyer, 'POST', input)).status, 403);

      // UC-ACQ-05: il cliente vede il biglietto «Utilizzato», con data e ora dell'ingresso.
      const [used] = (await call(ticketsPath, buyer)).body.tickets;
      assert.equal(used.status, 'UTILIZZATO');
      assert.equal(used.usedAt, admitted.body.entry.at);
      assert.equal((await call(ticketsPath, staff)).status, 404);

      // UC-ACQ-05, «I miei biglietti»: tutti i biglietti del cliente, a pagine, senza codici.
      for (let order = 0; order < 5; order++)
        await publish(
          paidOrder(randomUUID(), { seats: 4, eventId, organizerId, buyerSubject: 'cliente' }),
        );
      await eventually(
        () => db.collection('tickets').countDocuments({ buyerSubject: 'cliente' }),
        (found) => found === 21,
      );
      const first = await call('/api/v1/tickets', buyer);
      assert.equal(first.status, 200);
      assert.equal(first.headers.get('cache-control'), 'no-store');
      assert.equal(first.body.total, 21);
      assert.equal(first.body.pageSize, 20);
      assert.equal(first.body.tickets.length, 20);
      const second = await call('/api/v1/tickets?page=2', buyer);
      // Il biglietto del primo acquisto è il più vecchio: sta in fondo, ed è quello usato.
      assert.deepEqual(second.body.tickets, [{ ...used, orderId, eventId }]);
      assert.ok(first.body.tickets.every((item) => item.id !== used.id && item.code === undefined));
      // Un altro cliente non vede niente, e nessun parametro cambia di chi sono i biglietti.
      const nobody = await call('/api/v1/tickets', another);
      assert.deepEqual([nobody.body.total, nobody.body.tickets], [0, []]);
      assert.equal((await call('/api/v1/tickets?buyerSubject=cliente', another)).status, 422);
      assert.equal((await call('/api/v1/tickets?page=0', buyer)).status, 422);
      assert.equal((await call('/api/v1/tickets')).status, 401);

      // La revoca vale da subito.
      assert.equal((await call(`${staffPath}/${userId}`, manager, 'DELETE')).status, 200);
      const revoked = await call(`/api/v1/check-in/events/${eventId}`, staff);
      assert.equal(revoked.status, 403);
      assert.equal(revoked.body.code, 'NOT_ASSIGNED');
    } finally {
      await connection?.close();
      await service?.close();
      await identity.close();
      await cleanBroker(namespace);
    }
  },
);
