import assert from 'node:assert/strict';
import test from 'node:test';
import { CANCEL_WARNING, REPLACE_WARNING } from '../app/booking/warnings.ts';

// UC-ACQ-01, flusso 1b: prima di sostituire o annullare, il cliente legge che cosa succede.
test('l’avviso di sostituzione dice che la prenotazione sarà annullata e i biglietti potrebbero non tornare', () => {
  assert.match(REPLACE_WARNING, /annullata prima della nuova selezione/);
  assert.match(REPLACE_WARNING, /potrebbero non essere più disponibili/);
});

test('l’annullamento chiede conferma e avvisa che i biglietti tornano in vendita', () => {
  assert.match(CANCEL_WARNING, /annullare la prenotazione/);
  assert.match(CANCEL_WARNING, /tornano in vendita/);
});
