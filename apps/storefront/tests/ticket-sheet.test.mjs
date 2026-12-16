import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TicketSheet } from '../app/booking/ticket-sheet.tsx';

const code = 'codice-di-prova-0123456789abcdef';
const props = {
  event: {
    title: 'Concerto di prova',
    startsAt: '2027-01-16T19:30:00.000Z',
    timeZone: 'Europe/Rome',
    venueName: 'Auditorium del Porto',
    address: 'Via del Molo 1',
    city: 'Salerno',
  },
  ticket: {
    id: '00000000-0000-4000-8000-000000000001',
    sectorName: 'B',
    row: 2,
    number: 5,
    categoryName: 'Platea',
    status: 'EMESSO',
    usedAt: null,
  },
  code,
  qrSrc: '/api/v1/orders/o/tickets/t/qr',
};
const render = (changes = {}) =>
  renderToStaticMarkup(createElement(TicketSheet, { ...props, ...changes }));

// UC-ACQ-05, 4a: dati del biglietto, lo stesso QR e sotto il codice completo in chiaro.
test('the printable ticket carries the event, the seat, the QR and the full code under it', () => {
  const html = render();
  for (const text of [
    'Concerto di prova',
    '16 gennaio 2027',
    '20:30',
    'Auditorium del Porto, Via del Molo 1, Salerno',
    'Platea',
    'Fila 2, posto 5',
    'Emesso',
  ])
    assert.ok(html.includes(text), text);
  assert.ok(html.includes(`src="${props.qrSrc}"`));
  assert.ok(html.indexOf(props.qrSrc) < html.indexOf(`>${code}</code>`));
});

test('a used ticket says when it was used', () => {
  const html = render({
    ticket: { ...props.ticket, status: 'UTILIZZATO', usedAt: '2027-01-16T19:00:00.000Z' },
  });
  assert.match(html, /Utilizzato:.*16 gennaio 2027.*20:00/);
  assert.ok(!html.includes('>Emesso<'));
  // Un biglietto usato non invita a presentarsi all'ingresso.
  assert.ok(html.includes('non vale più'));
  assert.ok(!html.includes('Mostra il QR all’ingresso'));
});

// UC-EVT-03: un biglietto senza posto numerato lo dice, e non scrive una fila e un posto finti.
test('a ticket without a numbered seat says so instead of a row and a seat', () => {
  const html = render({
    ticket: { ...props.ticket, sectorName: '', row: 1, number: 1, unnumbered: true },
  });
  assert.ok(html.includes('Posto non numerato'));
  assert.ok(!html.includes('Fila 1'));
  assert.ok(html.includes(`src="${props.qrSrc}"`));
});

// UC-EVT-06: la fascia dell'organizzatore sta in cima; tutto il resto resta leggibile e uguale.
test('the organizer brand band replaces the default brand and leaves every ticket fact in place', () => {
  const brand = createElement('div', { className: 'ef-ticket-brand' }, 'Teatro Verdi');
  const html = render({ brand });
  assert.ok(html.includes('Teatro Verdi'));
  assert.ok(!html.includes('SAES-OPS'));
  for (const text of ['Concerto di prova', 'Platea', 'Fila 2, posto 5', 'Emesso'])
    assert.ok(html.includes(text), text);
  assert.ok(html.includes(`src="${props.qrSrc}"`));
  assert.ok(html.indexOf('Teatro Verdi') < html.indexOf('Concerto di prova'));
  assert.ok(html.indexOf(props.qrSrc) < html.indexOf(`>${code}</code>`));
});
