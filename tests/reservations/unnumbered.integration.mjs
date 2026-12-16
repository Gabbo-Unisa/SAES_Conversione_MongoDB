/**
 * Biglietti senza posto numerato (UC-EVT-03, flusso principale; UC-ACQ-01): la categoria ha una
 * quantità e Reservation la conta con un contatore, non con posti veri. Le regole di concorrenza
 * sono le stesse dei posti: niente vendite oltre la quantità, un solo esito definitivo.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { reservationsService } from '../helpers/reservations-service.mjs';
import { stockKey } from '../../services/reservations/dist/collections.js';

let first, second;
const copies = () => [first.origin, second.origin];
before(async () => {
  first = await reservationsService();
  second = await reservationsService({ identity: first.identity, database: first.fixture });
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

const standing = (quantity) => [{ id: 'standard', name: 'Platea', priceMinor: 2500, quantity }];
const stockOf = (eventId, categoryId = 'standard') =>
  first.data.stock.findOne({ _id: stockKey(eventId, categoryId) });
/** Vendita di soli biglietti senza posto numerato. */
const unnumbered = (quantity) => first.sale({ seats: 0, categories: standing(quantity) });
const tickets = (quantity, categoryId = 'standard') => ({ tickets: [{ categoryId, quantity }] });

test('i biglietti senza posto numerato hanno un contatore, non posti', async () => {
  const sale = await unnumbered(5);
  assert.equal(await first.data.seats.countDocuments({ eventId: sale.id }), 0);
  const stock = await stockOf(sale.id);
  assert.deepEqual([stock.quantity, stock.held, stock.sold], [5, 0, 0]);
  const token = await first.buyer('contatore');
  const { status, body } = await first.reserve(token, sale.id, tickets(2));
  assert.equal(status, 201, JSON.stringify(body));
  assert.deepEqual(
    body.items.map((item) => [item.seatId, item.unnumbered, item.categoryId]),
    [
      ['U1', true, 'standard'],
      ['U2', true, 'standard'],
    ],
  );
  assert.equal(body.totalMinor, 5000);
  assert.deepEqual([(await stockOf(sale.id)).held, (await stockOf(sale.id)).sold], [2, 0]);
});

test('non si possono scegliere posti in una categoria che non ne ha', async () => {
  const sale = await unnumbered(5);
  const token = await first.buyer('senza-mappa');
  const result = await first.reserve(token, sale.id, ['r1-s1']);
  assert.deepEqual([result.status, result.body.code], [422, 'INVALID_SEATS']);
  assert.equal((await stockOf(sale.id)).held, 0);
});

test('annullare o far scadere restituisce i biglietti, una volta sola', async () => {
  const sale = await unnumbered(4);
  const token = await first.buyer('rilascio');
  const { body } = await first.reserve(token, sale.id, tickets(3));
  await first.expireAt(body.id);
  await Promise.all([first.timer.sweep(), second.timer.sweep(), first.timer.sweep()]);
  const stock = await stockOf(sale.id);
  assert.deepEqual([stock.held, stock.sold], [0, 0]);
  assert.equal((await first.stored(body.id)).state, 'SCADUTA');
  assert.equal((await first.messages(body.id, 'prenotazione.scaduta')).length, 1);
  // Si può prenotare di nuovo la quantità intera.
  const again = await first.reserve(await first.buyer('rilascio-2'), sale.id, tickets(4));
  assert.equal(again.status, 201, JSON.stringify(again.body));
});

test('100 clienti sugli ultimi 3 biglietti: ne passano 3, mai uno di più', async () => {
  const sale = await unnumbered(3);
  const tokens = await Promise.all(Array.from({ length: 100 }, (_, i) => first.buyer(`u-${i}`)));
  const responses = await Promise.all(
    tokens.map((token, i) => first.reserve(token, sale.id, tickets(1), undefined, copies()[i % 2])),
  );
  const won = responses.filter((r) => r.status === 201);
  assert.equal(won.length, 3, JSON.stringify(responses.map((r) => [r.status, r.body.code])));
  assert.ok(responses.every((r) => r.status === 201 || r.body.code === 'TICKETS_UNAVAILABLE'));
  const stock = await stockOf(sale.id);
  assert.deepEqual([stock.held, stock.sold], [3, 0]);
});

test('40 clienti da 2 biglietti su 30: mai oltre la quantità', async () => {
  const sale = await unnumbered(30);
  const tokens = await Promise.all(Array.from({ length: 40 }, (_, i) => first.buyer(`d-${i}`)));
  const responses = await Promise.all(
    tokens.map((token, i) => first.reserve(token, sale.id, tickets(2), undefined, copies()[i % 2])),
  );
  const won = responses.filter((r) => r.status === 201);
  assert.equal(won.length, 15, JSON.stringify(responses.map((r) => [r.status, r.body.code])));
  assert.equal((await stockOf(sale.id)).held, 30);
});

test('conferma del pagamento e scadenza insieme: il contatore finisce giusto', async () => {
  const outcomes = new Set();
  for (let round = 0; round < 12; round++) {
    const sale = await unnumbered(2);
    const subject = `gara-u-${round}`;
    const { body } = await first.reserve(await first.buyer(subject), sale.id, tickets(2));
    const { orderId } = await first.pay(body.id, subject);
    const deadline = new Date(Date.now() - 1);
    await first.paymentDeadlineAt(body.id, deadline);
    const verifiedAt = new Date(+deadline - 10).toISOString();
    const confirm = () => first.settle(body.id, orderId, 'ACCETTATO', verifiedAt);
    const expire = () => second.timer.sweep();
    if (round % 3 === 0) await confirm();
    if (round % 3 === 1) await expire();
    const results = await Promise.all([confirm(), expire(), confirm()]);
    const answers = results.filter(Boolean).map((r) => r.body.converted);
    assert.equal(new Set(answers).size, 1);
    const saved = await first.stored(body.id);
    const stock = await stockOf(sale.id);
    outcomes.add(saved.state);
    if (answers[0]) {
      assert.equal(saved.state, 'CONVERTITA');
      assert.deepEqual([stock.held, stock.sold], [0, 2]);
    } else {
      assert.equal(saved.state, 'SCADUTA');
      assert.deepEqual([stock.held, stock.sold], [0, 0]);
    }
    await Promise.all([first.timer.sweep(), second.timer.sweep()]);
    assert.deepEqual(
      [(await stockOf(sale.id)).held, (await stockOf(sale.id)).sold],
      [stock.held, stock.sold],
    );
  }
  assert.equal(
    outcomes.size,
    2,
    'Servono tutti e due gli esiti, altrimenti la prova non dice nulla',
  );
});

test('evento misto: categoria con quantità e categoria con posti sulla mappa', async () => {
  const categories = [
    { id: 'standard', name: 'Platea', priceMinor: 2500 },
    { id: 'floor', name: 'Parterre', priceMinor: 1500, quantity: 10 },
  ];
  const sale = await first.sale({ seats: 4, categories: [categories[0], categories[1]] });
  assert.equal(await first.data.seats.countDocuments({ eventId: sale.id }), 4);
  // Nelle categorie a quantità non nascono posti: ci sono solo quelli della categoria con la mappa.
  const seats = await first.data.seats.find({ eventId: sale.id }).toArray();
  assert.ok(seats.every((seat) => seat.categoryId === 'standard'));
  const token = await first.buyer('misto');
  const { status, body } = await first.reserve(token, sale.id, {
    tickets: [
      { categoryId: 'standard', quantity: 1 },
      { categoryId: 'floor', quantity: 2 },
    ],
  });
  assert.equal(status, 201, JSON.stringify(body));
  assert.equal(body.items.filter((item) => item.unnumbered).length, 2);
  assert.equal(body.totalMinor, 2500 + 2 * 1500);
  assert.equal(await first.countSeats(sale.id, 'RISERVATO'), 1);
  assert.equal((await stockOf(sale.id, 'floor')).held, 2);
});

test('ridurre la quantità sotto i biglietti già presi è rifiutato, con i numeri', async () => {
  const sale = await unnumbered(10);
  const token = await first.buyer('riduzione');
  assert.equal((await first.reserve(token, sale.id, tickets(4))).status, 201);
  const answer = await first.change(sale.id, { ...sale.snapshot, categories: standing(3) });
  assert.equal(answer.eventType, 'vendita.modifica-rifiutata');
  assert.equal(answer.data.code, 'QUANTITY_IN_USE');
  assert.deepEqual(answer.data.quantities, [
    { categoryName: 'Platea', sold: 0, reserved: 4, requested: 3 },
  ]);
  assert.equal((await stockOf(sale.id)).quantity, 10);
  // Scendere fino ai biglietti presi è ammesso, e anche salire.
  assert.equal(
    (await first.change(sale.id, { ...sale.snapshot, categories: standing(4) }, 2)).eventType,
    'vendita.modificata',
  );
  assert.equal((await stockOf(sale.id)).quantity, 4);
  assert.equal(
    (await first.change(sale.id, { ...sale.snapshot, categories: standing(20) }, 3)).eventType,
    'vendita.modificata',
  );
  assert.equal((await stockOf(sale.id)).quantity, 20);
});

test('riduzione della quantità e prenotazioni insieme: mai più biglietti della quantità', async () => {
  for (let round = 0; round < 6; round++) {
    const sale = await unnumbered(10);
    const tokens = await Promise.all(Array.from({ length: 10 }, () => first.buyer()));
    const [answer, ...results] = await Promise.all([
      first.change(sale.id, { ...sale.snapshot, categories: standing(5) }),
      ...tokens.map((token, i) =>
        first.reserve(token, sale.id, tickets(1), undefined, copies()[i % 2]),
      ),
    ]);
    const reserved = results.filter(({ status }) => status === 201).length;
    for (const { status, body } of results)
      assert.ok(status < 500, `${status} ${JSON.stringify(body)}`);
    const stock = await stockOf(sale.id);
    assert.equal(stock.held, reserved);
    assert.ok(stock.held + stock.sold <= stock.quantity, JSON.stringify(stock));
    assert.equal(
      stock.quantity,
      answer.eventType === 'vendita.modificata' ? 5 : 10,
      JSON.stringify([answer.eventType, stock]),
    );
  }
});

test('una categoria a quantità non si toglie e non passa alla mappa se ha biglietti presi', async () => {
  const sale = await unnumbered(10);
  const token = await first.buyer('toglie');
  assert.equal((await first.reserve(token, sale.id, tickets(2))).status, 201);
  const other = [{ id: 'altra', name: 'Altra', priceMinor: 1000, quantity: 5 }];
  // Tolta: vale come quantità zero.
  const removed = await first.change(sale.id, { ...sale.snapshot, categories: other });
  assert.deepEqual(
    [removed.eventType, removed.data.code],
    ['vendita.modifica-rifiutata', 'QUANTITY_IN_USE'],
  );
  assert.deepEqual(removed.data.quantities, [
    { categoryName: 'Platea', sold: 0, reserved: 2, requested: 0 },
  ]);
  // Passata ai posti sulla mappa: la quantità sparirebbe con i biglietti già presi.
  const seated = await first.change(
    sale.id,
    {
      ...sale.snapshot,
      categories: [{ id: 'standard', name: 'Platea', priceMinor: 2500 }],
      seats: [{ seatId: 'r1-s1', row: 1, number: 1, categoryId: 'standard' }],
    },
    2,
  );
  assert.equal(seated.eventType, 'vendita.modifica-rifiutata');
  assert.equal(seated.data.code, 'QUANTITY_IN_USE');
  // Nulla è cambiato: il contatore è intatto e non è nato nessun posto.
  const stock = await stockOf(sale.id);
  assert.deepEqual([stock.quantity, stock.held, stock.sold], [10, 2, 0]);
  assert.equal(await first.data.seats.countDocuments({ eventId: sale.id }), 0);
  // Senza biglietti presi la stessa categoria si può togliere.
  const free = await unnumbered(10);
  assert.equal(
    (await first.change(free.id, { ...free.snapshot, categories: other })).eventType,
    'vendita.modificata',
  );
  assert.equal(
    await first.data.stock.countDocuments({ eventId: free.id, categoryId: 'standard' }),
    0,
  );
});

test('due categorie a quantità nella stessa prenotazione: biglietti con codici diversi', async () => {
  const sale = await first.sale({
    seats: 0,
    categories: [
      { id: 'standard', name: 'Platea', priceMinor: 2500, quantity: 5 },
      { id: 'galleria', name: 'Galleria', priceMinor: 1500, quantity: 5 },
    ],
  });
  const token = await first.buyer('due-categorie');
  const { status, body } = await first.reserve(token, sale.id, {
    tickets: [
      { categoryId: 'standard', quantity: 1 },
      { categoryId: 'galleria', quantity: 2 },
    ],
  });
  assert.equal(status, 201, JSON.stringify(body));
  assert.deepEqual(
    body.items.map((item) => [item.seatId, item.categoryId]),
    [
      ['U1', 'standard'],
      ['U2', 'galleria'],
      ['U3', 'galleria'],
    ],
  );
  assert.equal(new Set(body.items.map((item) => item.seatId)).size, 3);
});
