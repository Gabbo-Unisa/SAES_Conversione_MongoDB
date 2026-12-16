import assert from 'node:assert/strict';
import test from 'node:test';
import { googleCancelDestination } from '../app/identity-api.ts';

// UC-ACC-03, 3a: chi annulla l'accesso con Google torna alla pagina da cui era partito.
test('a cancelled Google sign-in goes back to the page it started from', () => {
  assert.equal(
    googleCancelDestination({ errore: 'google', error: 'access_denied', returnTo: '/events/abc' }),
    '/events/abc',
  );
  assert.equal(googleCancelDestination({ errore: 'google', error: 'access_denied' }), '/');
});

test('only a real cancellation skips the sign-in page, and never to another site', () => {
  assert.equal(googleCancelDestination({ errore: 'google' }), null);
  assert.equal(googleCancelDestination({ errore: 'google', error: 'server_error' }), null);
  assert.equal(googleCancelDestination({ error: 'access_denied' }), null);
  for (const returnTo of ['https://evil.test', '//evil.test', '/api/v1/admin', ['/a', '/b']])
    assert.equal(
      googleCancelDestination({ errore: 'google', error: 'access_denied', returnTo }),
      '/',
    );
});

// UC-ACC-03, 5b: Identity non collega da sola; il cliente passa dalla password e dalla conferma.
test('the not-linked error leads to the password sign-in, then to the confirmation page', async () => {
  const { googleNotLinked, googleLinkPage } = await import('../app/identity-api.ts');
  assert.equal(googleNotLinked({ errore: 'google', error: 'account_not_linked' }), true);
  assert.equal(googleNotLinked({ errore: 'google', error: 'account not linked' }), true);
  assert.equal(googleNotLinked({ errore: 'google', error: 'access_denied' }), false);
  assert.equal(googleNotLinked({ error: 'account_not_linked' }), false);
  assert.equal(googleLinkPage('/events/1?a=b'), '/collega-google?returnTo=%2Fevents%2F1%3Fa%3Db');
});
