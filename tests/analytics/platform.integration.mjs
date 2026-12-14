/** Cruscotti dell'amministratore (UC-REP-03, UC-REP-04, UC-ADM-04 flusso 6a). */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { analyticsService } from '../helpers/analytics-service.mjs';

let analytics, admin, alfa, beta, past, running, future, betaEvent;

const HOUR = 3_600_000;
const at = (hours) => new Date(Date.now() + hours * HOUR).toISOString();

before(async () => {
  analytics = await analyticsService();
  admin = await analytics.admin();
  alfa = await analytics.organizer('Alfa Eventi');
  beta = await analytics.organizer('Beta Eventi');
  past = await analytics.published(alfa, {
    title: 'Passato',
    startsAt: '2020-03-10T20:00:00.000Z',
  });
  running = await analytics.published(alfa, { title: 'In corso', startsAt: at(-1), endsAt: at(2) });
  future = await analytics.published(alfa, { title: 'Futuro' });
  betaEvent = await analytics.published(beta, { title: 'Di Beta' });
  const { messages, completed, entered } = analytics;
  // Alfa: 2 biglietti per l'evento passato, 2 + 1 per quello futuro. Beta: 2.
  await messages.handle(completed(past, { totalMinor: 2000, paidAt: '2020-03-01T10:00:00.000Z' }));
  await messages.handle(completed(future, { totalMinor: 6000 }));
  await messages.handle(completed(future, { totalMinor: 2000, ticketCount: 1 }));
  await messages.handle(completed(betaEvent, { totalMinor: 30000 }));
  const entry = entered(past);
  await messages.handle(entry);
  // Lo stesso ingresso annunciato di nuovo non si conta due volte.
  await messages.handle({ ...entry, eventId: randomUUID() });
  await messages.handle(entered(past));
  await messages.handle(entered(running));
});
after(() => analytics?.close());

const platform = async (query = '') => {
  const result = await analytics.request(`/api/v1/admin/reports/platform?${query}`, admin);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return result.body;
};
const sales = async (query = '') => {
  const result = await analytics.request(`/api/v1/admin/reports/sales?${query}`, admin);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return result.body;
};

test('il cruscotto conta eventi per stato, biglietti e ingressi, anche per organizzatore', async () => {
  const report = await platform();
  assert.deepEqual(report.totals, {
    events: 4,
    eventsByState: { PUBBLICATO: 2, IN_CORSO: 1, CONCLUSO: 1 },
    tickets: 7,
    entries: 3,
  });
  assert.deepEqual(
    report.organizers.map((row) => [row.name, row.events, row.tickets, row.entries]),
    [
      ['Alfa Eventi', 3, 5, 3],
      ['Beta Eventi', 1, 2, 0],
    ],
  );
  assert.equal(report.events, null);
});

test('i filtri per organizzatore, stato e periodo di svolgimento valgono su tutti i numeri', async () => {
  const detail = await platform(`organizerId=${alfa.id}`);
  assert.equal(detail.totals.events, 3);
  assert.deepEqual(
    detail.events.map((row) => [row.title, row.state, row.tickets, row.entries]),
    [
      ['Futuro', 'PUBBLICATO', 3, 0],
      ['In corso', 'IN_CORSO', 0, 1],
      ['Passato', 'CONCLUSO', 2, 2],
    ],
  );
  const some = await platform('state=CONCLUSO&state=IN_CORSO');
  assert.deepEqual([some.totals.events, some.totals.tickets, some.totals.entries], [2, 2, 3]);
  const one = await platform('state=CONCLUSO');
  assert.equal(one.totals.events, 1);
  const period = await platform('from=2020-01-01&to=2020-12-31');
  assert.deepEqual([period.totals.events, period.totals.tickets], [1, 2]);
  const nothing = await platform('from=1999-01-01&to=1999-01-02');
  assert.deepEqual([nothing.totals.events, nothing.totals.entries, nothing.organizers], [0, 0, []]);
});

test('vendite e commissioni: totali, organizzatori e quota di ogni evento', async () => {
  const report = await sales();
  assert.deepEqual(report.totals, {
    orders: 4,
    tickets: 7,
    revenueMinor: 40000,
    commissionMinor: 2000,
    netMinor: 38000,
  });
  assert.deepEqual(
    report.organizers.map((row) => [row.name, row.revenueMinor, row.commissionMinor]),
    [
      ['Beta Eventi', 30000, 1500],
      ['Alfa Eventi', 10000, 500],
    ],
  );
  assert.equal(report.events, null);

  const detail = await sales(`organizerId=${alfa.id}`);
  assert.equal(detail.totals.revenueMinor, 10000);
  assert.deepEqual(
    detail.events.map((row) => [row.title, row.revenueMinor, row.share]),
    [
      ['Futuro', 8000, 80],
      ['Passato', 2000, 20],
      ['In corso', 0, 0],
    ],
  );
  // Il periodo è quello dell'acquisto (conferma del pagamento), non quello dell'evento.
  const march = await sales(`organizerId=${alfa.id}&from=2020-03-01&to=2020-03-01`);
  assert.deepEqual([march.totals.revenueMinor, march.totals.orders], [2000, 1]);
  const nothing = await sales(`organizerId=${alfa.id}&from=1999-01-01&to=1999-01-02`);
  assert.equal(nothing.totals.revenueMinor, 0);
  assert.deepEqual(
    nothing.events.map((row) => row.share),
    [null, null, null],
  );
});

test('i dati di vendita di un solo evento', async () => {
  const result = await analytics.request(`/api/v1/admin/reports/events/${past.id}`, admin);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.deepEqual(result.body, {
    currency: 'EUR',
    eventId: past.id,
    entries: 2,
    orders: 1,
    tickets: 2,
    revenueMinor: 2000,
    commissionMinor: 100,
    netMinor: 1900,
  });
  const unknown = await analytics.request(`/api/v1/admin/reports/events/${randomUUID()}`, admin);
  assert.equal(unknown.status, 404);
});

test('i cruscotti della piattaforma sono solo dell’amministratore', async () => {
  for (const path of ['platform', 'sales', `events/${past.id}`]) {
    const url = `/api/v1/admin/reports/${path}`;
    assert.equal((await analytics.request(url, alfa.auth)).status, 403, path);
    assert.equal((await analytics.request(url)).status, 401, path);
  }
  for (const query of ['state=BOZZA', 'from=2021-01-02&to=2021-01-01', 'organizerId=x', 'altro=1'])
    assert.equal(
      (await analytics.request(`/api/v1/admin/reports/platform?${query}`, admin)).status,
      422,
      query,
    );
});
