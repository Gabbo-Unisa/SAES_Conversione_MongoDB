'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { createApiClient } from '@eventflow/api-client';
import { Alert, Button, Field } from '@eventflow/ui';
import { changePassword, destinationAfterSignIn, IdentityError } from './identity-api';

type State =
  | { step: 'loading' }
  | { step: 'form'; temporary: boolean; roles: string[] }
  | { step: 'error'; message: string };

/**
 * Cambio della password (UC-ACC-02, flusso 4a). Gestori, addetti e il primo amministratore
 * ricevono credenziali temporanee: al primo accesso arrivano qui e non possono fare altro finché
 * non scelgono una password nuova. Serve anche a chi vuole semplicemente cambiarla.
 */
export function PasswordForm({ returnTo }: { returnTo: string }) {
  const [state, setState] = useState<State>({ step: 'loading' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    createApiClient()
      .getSession()
      .then((session) => {
        if (!session.user) location.replace(`/accedi?returnTo=${encodeURIComponent(returnTo)}`);
        else
          setState({
            step: 'form',
            temporary: session.user.passwordChangeRequired === true,
            roles: session.user.roles ?? [],
          });
      })
      .catch(() =>
        setState({
          step: 'error',
          message: 'Impossibile verificare l’account. Ricarica la pagina.',
        }),
      );
  }, [returnTo]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.step !== 'form') return;
    const form = new FormData(event.currentTarget);
    const current = String(form.get('currentPassword') ?? '');
    const next = String(form.get('newPassword') ?? '');
    if (next !== String(form.get('confirmPassword') ?? '')) {
      setError('Le due nuove password non coincidono.');
      return;
    }
    if (next === current) {
      setError('La nuova password deve essere diversa da quella attuale.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await changePassword(current, next);
      location.assign(destinationAfterSignIn({ roles: state.roles }, returnTo));
    } catch (failure) {
      setError(
        failure instanceof IdentityError ? failure.message : 'Qualcosa è andato storto. Riprova.',
      );
      setBusy(false);
    }
  }

  if (state.step === 'loading') return <p role="status">Caricamento…</p>;
  if (state.step === 'error') return <Alert>{state.message}</Alert>;
  return (
    <div className="auth-card">
      <h1>{state.temporary ? 'Scegli la tua password' : 'Cambia la password'}</h1>
      {state.temporary && (
        <p className="auth-hint">
          Hai fatto l’accesso con una password temporanea. Prima di continuare scegline una nuova,
          che conoscerai solo tu.
        </p>
      )}
      {error && <Alert>{error}</Alert>}
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <Field
          label={state.temporary ? 'Password temporanea' : 'Password attuale'}
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
        />
        <Field
          label="Nuova password"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
        />
        <Field
          label="Ripeti la nuova password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
        />
        <p className="auth-hint">Almeno 8 caratteri.</p>
        <Button type="submit" disabled={busy}>
          Salva la nuova password
        </Button>
      </form>
    </div>
  );
}
