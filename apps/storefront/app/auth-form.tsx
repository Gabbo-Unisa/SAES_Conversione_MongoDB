'use client';

import { useState, type FormEvent } from 'react';
import { createApiClient } from '@eventflow/api-client';
import { Alert, Button, Field } from '@eventflow/ui';
import {
  destinationAfterSignIn,
  IdentityError,
  signIn,
  signInWithGoogle,
  signUp,
} from './identity-api';

type Mode = 'sign-in' | 'sign-up';

/**
 * Modulo di accesso e registrazione (UC-ACC-01, UC-ACC-02, UC-ACC-03).
 * Il pulsante di Google sta sempre sotto email e password, e compare solo se l'installazione ha
 * registrato il sito presso Google.
 */
export function AuthForm({
  mode,
  returnTo,
  google,
  initialError,
}: {
  mode: Mode;
  returnTo: string;
  google: boolean;
  initialError?: string | undefined;
}) {
  const [error, setError] = useState(initialError ?? '');
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>, after?: () => Promise<void> | void) {
    setBusy(true);
    setError('');
    try {
      await action();
      await after?.();
    } catch (failure) {
      setError(
        failure instanceof IdentityError ? failure.message : 'Qualcosa è andato storto. Riprova.',
      );
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    const password = String(form.get('password') ?? '');
    void run(
      () =>
        mode === 'sign-in'
          ? signIn(text('email'), password)
          : signUp({
              givenName: text('givenName'),
              familyName: text('familyName'),
              email: text('email'),
              password,
            }),
      // Il cookie di sessione è già nel browser: si chiede la sessione per sapere dove andare
      // (password temporanea da cambiare, area dell'organizzatore o pagina di partenza).
      async () => {
        const session = await createApiClient()
          .getSession()
          .catch(() => ({ user: null }));
        location.assign(destinationAfterSignIn(session.user, returnTo));
      },
    );
  }

  const other = `?returnTo=${encodeURIComponent(returnTo)}`;
  return (
    <div className="auth-card">
      <h1>{mode === 'sign-in' ? 'Accedi' : 'Crea il tuo account'}</h1>
      {error && <Alert>{error}</Alert>}
      <form className="auth-form" onSubmit={submit}>
        {mode === 'sign-up' && (
          <div className="auth-names">
            <Field
              label="Nome"
              name="givenName"
              autoComplete="given-name"
              required
              maxLength={100}
            />
            <Field
              label="Cognome"
              name="familyName"
              autoComplete="family-name"
              required
              maxLength={100}
            />
          </div>
        )}
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
          required
          minLength={mode === 'sign-up' ? 8 : undefined}
          maxLength={128}
        />
        {mode === 'sign-up' && <p className="auth-hint">Almeno 8 caratteri.</p>}
        <Button type="submit" disabled={busy}>
          {mode === 'sign-in' ? 'Accedi' : 'Registrati'}
        </Button>
      </form>
      {google && (
        <>
          <p className="auth-divider">oppure</p>
          <Button
            variant="secondary"
            className="auth-google"
            disabled={busy}
            onClick={() => void run(() => signInWithGoogle(returnTo))}
          >
            Accedi con Google
          </Button>
        </>
      )}
      <p className="auth-switch">
        {mode === 'sign-in' ? (
          <>
            Nuovo utente? <a href={`/registrati${other}`}>Registrati</a>
          </>
        ) : (
          <>
            Hai già un account? <a href={`/accedi${other}`}>Accedi</a>
          </>
        )}
      </p>
    </div>
  );
}
