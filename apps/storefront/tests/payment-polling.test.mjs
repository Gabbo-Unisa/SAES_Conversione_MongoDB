import assert from 'node:assert/strict';
import test from 'node:test';
import { paymentPolling } from '../app/booking/payment-polling.ts';

const preparing = { state: 'IN_PREPARAZIONE', canPay: false };
const payable = { state: 'DA_PAGARE', canPay: true };

test('una connessione aperta non rallenta il controllo di un pagamento ancora senza esito', () => {
  assert.equal(paymentPolling(preparing, 'IN_ATTESA', true), 3000);
  assert.equal(paymentPolling(null, 'IN_ATTESA', true), 3000);
  assert.equal(paymentPolling(payable, 'IN_ATTESA', true), 30000);
  assert.equal(paymentPolling(payable, 'IN_ATTESA', false), 3000);
  assert.equal(paymentPolling(payable, 'IN_ATTESA', true, true), 3000);
});

test('dopo un annullamento si guarda il pagamento finché non è definitivo', () => {
  for (const live of [true, false]) {
    assert.equal(paymentPolling(payable, 'ANNULLATO', live), 3000);
    assert.equal(
      paymentPolling({ state: 'IN_ELABORAZIONE', canPay: false }, 'ANNULLATO', live),
      3000,
    );
    for (const state of ['ACCETTATO', 'RIFIUTATO', 'CHIUSO', 'DA_VERIFICARE'])
      assert.equal(paymentPolling({ state, canPay: false }, 'ANNULLATO', live), false);
    // Il pagamento non è mai partito.
    assert.equal(paymentPolling(null, 'ANNULLATO', live), false);
  }
});
