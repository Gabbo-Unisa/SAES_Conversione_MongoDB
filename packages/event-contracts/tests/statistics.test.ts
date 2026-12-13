import { expect, test } from 'vitest';
import { commerceRoutes } from '../src/index';

test('i cruscotti ricevono solo gli ordini completati', () => {
  expect(commerceRoutes.statistics).toEqual(['ordine.completato']);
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
    'SaleProvisionRequested.v1',
    'SaleAvailabilityRequested.v1',
    'SaleChangeRequested.v1',
  ]);
});
