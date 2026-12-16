import { expect, test } from 'vitest';
import { commerceRoutes } from '../src/index';

test('i cruscotti ricevono eventi, organizzatori, ordini completati e ingressi', () => {
  expect(commerceRoutes.analytics).toEqual([
    'evento.creato',
    'evento.modificato',
    'evento.pubblicato',
    'organizzatore.registrato',
    'organizzatore.modificato',
    'ordine.completato',
    'ingresso.registrato',
  ]);
  // Degli ordini contano solo quelli completati (traccia).
  expect(commerceRoutes.analytics).not.toContain('ordine.pagato');
});

test('ogni messaggio dell’acquisto arriva al servizio che lo aspetta', () => {
  expect(commerceRoutes.orders).toEqual([
    'pagamento.esito',
    'prenotazione.scaduta',
    'biglietti.emessi',
  ]);
  expect(commerceRoutes.payments).toEqual(['ordine.annullato']);
  expect(commerceRoutes.tickets).toContain('ordine.pagato');
  // Il cambio di stato della prenotazione passa dalle chiamate di Order, non dai messaggi.
  expect(commerceRoutes.reservations).toEqual([
    'vendita.attivazione-richiesta',
    'vendita.disponibilita-richiesta',
    'vendita.modifica-richiesta',
  ]);
});

test('Review riceve solo le date degli eventi e gli ingressi, nient’altro', () => {
  expect(commerceRoutes.reviews).toEqual([
    'evento.creato',
    'evento.modificato',
    'evento.pubblicato',
    'ingresso.registrato',
  ]);
  for (const type of ['ordine.completato', 'ordine.pagato', 'pagamento.esito'])
    expect(commerceRoutes.reviews).not.toContain(type);
});
