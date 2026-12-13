import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MyTicket } from '../app/booking/my-ticket.tsx';

const ticket = {
  id: '00000000-0000-4000-8000-000000000001',
  orderId: '00000000-0000-4000-8000-000000000002',
  eventId: '00000000-0000-4000-8000-000000000003',
  sectorName: 'B',
  row: 2,
  number: 5,
  categoryName: 'Platea',
  status: 'EMESSO',
  usedAt: null,
};
const event = {
  title: 'Concerto di prova',
  startsAt: '2027-01-16T19:30:00.000Z',
  timeZone: 'Europe/Rome',
  venueName: 'Auditorium del Porto',
  address: 'Via del Molo 1',
  city: 'Salerno',
};
const render = (props) =>
  renderToStaticMarkup(createElement(MyTicket, { ticket, event, ...props }));

// UC-ACQ-05, passi 2 e 3: l'elenco porta al dettaglio; QR e codice si vedono solo lì.
test('a ticket in the list links to its detail and shows no QR', () => {
  const html = render();
  for (const text of [
    'Concerto di prova',
    '16 gennaio 2027',
    'Fila 2, posto 5',
    'Platea',
    'Emesso',
  ])
    assert.ok(html.includes(text), text);
  assert.ok(html.includes(`href="/orders/${ticket.orderId}/tickets/${ticket.id}"`));
  assert.ok(!html.includes('<img') && !html.includes('<code'));
});

test('a used ticket stays in the list with the time of entry', () => {
  const used = { ...ticket, status: 'UTILIZZATO', usedAt: '2027-01-16T19:00:00.000Z' };
  assert.match(render({ ticket: used }), /Utilizzato:.*16 gennaio 2027.*20:00/);
});

test('a ticket whose event cannot be read can still be opened', () => {
  const html = render({ event: undefined, eventFailed: true });
  assert.ok(html.includes('Dati dell’evento non disponibili'));
  assert.ok(html.includes(`/tickets/${ticket.id}"`));
});
