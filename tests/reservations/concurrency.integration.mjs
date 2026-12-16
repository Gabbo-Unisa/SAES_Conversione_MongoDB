/**
 * Regole di concorrenza delle prenotazioni (UC-ACQ-01, UC-ACQ-02, UC-ACQ-04), con due copie del
 * servizio sullo stesso database: niente vendite oltre la capienza, una sola prenotazione per
 * cliente ed evento, nessun doppione da una richiesta ripetuta, un solo esito definitivo.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { reservationsService } from '../helpers/reservations-service.mjs';

let first, second;
const copies = () => [first.origin, second.origin];
before(async () => {
  first = await reservationsService();
  second = await reservationsService({ identity: first.identity, database: first.fixture });
  // Le due copie scaricano le chiavi dei token prima di misurare la gara.
  const token = await first.buyer('riscaldamento');
  for (const origin of copies())
    assert.equal(
      (
        await fetch(`${origin}/api/v1/reservations`, {
          headers: { authorization: `Bearer ${token}` },
        })
      ).status,
      200,
    );
});
after(async () => {
  await second?.close();
  await first?.close();
});

test('due clienti sullo stesso posto: uno lo prende, l’altro sa quale posto manca', async () => {
  const sale = await first.sale({ seats: 2 });
  const [anna, bruno] = await Promise.all([first.buyer('anna'), first.buyer('bruno')]);
  const results = await Promise.all([
    first.reserve(anna, sale.id, ['r1-s1'], undefined, first.origin),
    first.reserve(bruno, sale.id, ['r1-s1', 'r1-s2'], undefined, second.origin),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const loser = results.find((r) => r.status === 409).body;
  assert.equal(loser.code, 'SEATS_UNAVAILABLE');
  assert.ok(loser.fieldErrors.seatIds.includes('r1-s1'));
});

test('100 clienti su due copie del servizio: un solo vincitore per l’ultimo posto', async () => {
  const sale = await first.sale({ seats: 1 });
  const tokens = await Promise.all(Array.from({ length: 100 }, (_, i) => first.buyer(`gara-${i}`)));
  const responses = await Promise.all(
    tokens.map((token, i) => first.reserve(token, sale.id, ['r1-s1'], undefined, copies()[i % 2])),
  );
  const won = responses.filter((r) => r.status === 201);
  assert.equal(won.length, 1);
  assert.equal(
    responses.filter((r) => r.status === 409 && r.body.code === 'SEATS_UNAVAILABLE').length,
    99,
    JSON.stringify(responses.filter((r) => ![201, 409].includes(r.status)).map((r) => r.body)),
  );
  assert.equal(await first.data.reservations.countDocuments({ eventId: sale.id }), 1);
  const seat = await first.seat(sale.id, 'r1-s1');
  assert.deepEqual([seat.state, seat.reservationId], ['RISERVATO', won[0].body.id]);
});

test('scelta per quantità: 40 clienti da 2 biglietti su 30 posti, mai oltre la capienza', async () => {
  const sale = await first.sale({ seats: 30 });
  const tokens = await Promise.all(Array.from({ length: 40 }, (_, i) => first.buyer(`q-${i}`)));
  const responses = await Promise.all(
    tokens.map((token, i) =>
      first.reserve(
        token,
        sale.id,
        { tickets: [{ categoryId: 'standard', quantity: 2 }] },
        undefined,
        copies()[i % 2],
      ),
    ),
  );
  const won = responses.filter((r) => r.status === 201);
  assert.equal(won.length, 15, JSON.stringify(responses.map((r) => [r.status, r.body.code])));
  assert.ok(responses.every((r) => r.status === 201 || r.body.code === 'TICKETS_UNAVAILABLE'));
  const taken = won.flatMap((r) => r.body.items.map((item) => item.seatId));
  assert.equal(new Set(taken).size, 30);
  assert.equal(await first.countSeats(sale.id, 'LIBERO'), 0);
});

test('la stessa richiesta ripetuta 20 volte insieme crea una sola prenotazione', async () => {
  const sale = await first.sale();
  const token = await first.buyer('ripetuta');
  const key = randomUUID();
  const responses = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      first.reserve(
        token,
        i % 4 < 2 ? sale.id : sale.id.toUpperCase(),
        i % 2 ? ['r1-s1', 'r1-s2'] : ['r1-s2', 'r1-s1'],
        i % 3 ? key : key.toUpperCase(),
        copies()[i % 2],
      ),
    ),
  );
  for (const response of responses) {
    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.equal(response.body.id, responses[0].body.id);
  }
  assert.equal(await first.data.reservations.countDocuments({ eventId: sale.id }), 1);
  assert.equal(await first.countSeats(sale.id, 'RISERVATO'), 2);
});

test('due dispositivi dello stesso cliente non ottengono due prenotazioni', async () => {
  const sale = await first.sale({ seats: 12 });
  const token = await first.buyer('dispositivi');
  const responses = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      first.reserve(token, sale.id, [`r1-s${i + 1}`], undefined, copies()[i % 2]),
    ),
  );
  assert.equal(responses.filter((r) => r.status === 201).length, 1);
  assert.equal(responses.filter((r) => r.body.code === 'ACTIVE_RESERVATION').length, 11);
  assert.equal(await first.countSeats(sale.id, 'RISERVATO'), 1);
});

test('scelte incrociate mentre scadono e si annullano altre prenotazioni: mai a metà', async () => {
  const [a, b] = [await first.buyer('incrocio-a'), await first.buyer('incrocio-b')];
  for (let round = 0; round < 5; round++) {
    const sale = await first.sale();
    const oldA = (await first.reserve(a, sale.id, ['r1-s1', 'r1-s2'])).body;
    const oldB = (await first.reserve(b, sale.id, ['r1-s3', 'r1-s4'])).body;
    await first.expireAt(oldA.id);
    await first.expireAt(oldB.id);
    const [one, two] = await Promise.all([
      first.reserve(a, sale.id, ['r1-s2', 'r1-s3'], undefined, first.origin),
      first.reserve(b, sale.id, ['r1-s3', 'r1-s2'], undefined, second.origin),
      first.timer.sweep(),
      second.timer.sweep(),
      first.request(`/api/v1/reservations/${oldA.id}/cancel`, a, 'POST'),
      first.request(`/api/v1/reservations/${oldB.id}/cancel`, b, 'POST'),
    ]);
    assert.deepEqual([one.status, two.status].sort(), [201, 409]);
    const live = await first.data.reservations
      .find({ eventId: sale.id, state: { $in: ['ATTIVA', 'IN_PAGAMENTO'] } })
      .toArray();
    assert.equal(live.length, 1);
    const held = await first.data.seats.find({ eventId: sale.id, state: 'RISERVATO' }).toArray();
    assert.equal(held.length, 2);
    assert.ok(held.every((seat) => seat.reservationId === live[0]._id));
    for (const old of [oldA, oldB]) {
      assert.equal((await first.stored(old.id)).state, 'SCADUTA');
      assert.equal((await first.messages(old.id, 'prenotazione.scaduta')).length, 1);
    }
  }
});

test('la stessa prenotazione pagata da due dispositivi resta legata a un solo ordine', async () => {
  const sale = await first.sale();
  const { body } = await first.reserve(await first.buyer('doppio-ordine'), sale.id, ['r1-s1']);
  const results = await Promise.all(
    Array.from({ length: 10 }, () => first.pay(body.id, 'doppio-ordine')),
  );
  assert.ok(
    results.every((r) => r.status === 200),
    JSON.stringify(results[0].body),
  );
  const orders = new Set(results.map((r) => r.body.orderId));
  assert.equal(orders.size, 1);
  assert.equal((await first.stored(body.id)).payment.orderId, [...orders][0]);
});

test('conferma del pagamento e scadenza insieme: un solo esito definitivo', async () => {
  const outcomes = new Set();
  for (let round = 0; round < 12; round++) {
    const sale = await first.sale({ seats: 2 });
    const subject = `gara-esito-${round}`;
    const { body } = await first.reserve(await first.buyer(subject), sale.id, ['r1-s1', 'r1-s2']);
    const { orderId } = await first.pay(body.id, subject);
    // L'esito è stato verificato un attimo prima del limite, ma arriva quando il tempo è scaduto.
    const deadline = new Date(Date.now() - 1);
    await first.paymentDeadlineAt(body.id, deadline);
    const verifiedAt = new Date(+deadline - 10).toISOString();
    const confirm = () => first.settle(body.id, orderId, 'ACCETTATO', verifiedAt);
    const expire = () => second.timer.sweep();
    // Nei primi due giri su tre uno dei due arriva sicuramente per primo, nel terzo è una gara.
    if (round % 3 === 0) await confirm();
    if (round % 3 === 1) await expire();
    const results = await Promise.all([confirm(), expire(), confirm()]);
    const answers = results.filter(Boolean).map((r) => r.body.converted);
    assert.equal(new Set(answers).size, 1, 'Le due conferme devono avere la stessa risposta');
    const saved = await first.stored(body.id);
    const expected = answers[0]
      ? { state: 'CONVERTITA', seats: 'VENDUTO', messages: 0 }
      : { state: 'SCADUTA', seats: 'LIBERO', messages: 1 };
    outcomes.add(saved.state);
    assert.equal(saved.state, expected.state);
    assert.equal(await first.countSeats(sale.id, expected.seats), 2);
    assert.equal((await first.messages(body.id, 'prenotazione.scaduta')).length, expected.messages);
    // Un posto venduto non torna libero, un posto liberato non si vende: anche ripetendo tutto.
    await Promise.all([first.timer.sweep(), second.timer.sweep()]);
    assert.equal((await confirm()).body.converted, answers[0]);
    assert.equal(await first.countSeats(sale.id, expected.seats), 2);
  }
  assert.equal(
    outcomes.size,
    2,
    'Servono tutti e due gli esiti, altrimenti la prova non dice nulla',
  );
});

test('modifica e prenotazioni nello stesso momento: nessun posto prenotato sparisce', async () => {
  for (let round = 0; round < 6; round++) {
    const sale = await first.sale({ seats: 10 });
    const tokens = await Promise.all(Array.from({ length: 10 }, () => first.buyer()));
    // L'organizzatore toglie gli ultimi cinque posti mentre dieci clienti li prenotano tutti.
    const change = { ...sale.snapshot, seats: sale.snapshot.seats.slice(0, 5) };
    const [answer, ...results] = await Promise.all([
      first.change(sale.id, change),
      ...tokens.map((token, i) =>
        first.reserve(token, sale.id, [`r1-s${i + 1}`], undefined, copies()[i % 2]),
      ),
    ]);
    const reserved = results.filter(({ status }) => status === 201);
    for (const { status, body } of results)
      assert.ok(status < 500, `${status} ${JSON.stringify(body)}`);
    for (const { body } of reserved) {
      const seat = await first.seat(sale.id, body.items[0].seatId);
      assert.deepEqual([seat?.state, seat?.reservationId], ['RISERVATO', body.id]);
    }
    assert.equal(await first.countSeats(sale.id, 'RISERVATO'), reserved.length);
    const seats = await first.data.seats.countDocuments({ eventId: sale.id });
    assert.equal(seats, answer.eventType === 'vendita.modificata' ? 5 : 10);
  }
});
