'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { createApiClient } from '@eventflow/api-client';
import { Alert, Button, Field } from '@eventflow/ui';
import { completeProfile, IdentityError } from './identity-api';

type State =
  { step: 'loading' } | { step: 'form'; name: string } | { step: 'error'; message: string };

/**
 * Dopo l'accesso con Google: se Google non ha dato nome e cognome (account senza cognome), li chiede
 * prima di proseguire. Se ci sono già, torna subito alla pagina di partenza.
 */
export function ProfileForm({ returnTo }: { returnTo: string }) {
  const [state, setState] = useState<State>({ step: 'loading' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    createApiClient()
      .getSession()
      .then((session) => {
        if (!session.user) location.replace(`/accedi?returnTo=${encodeURIComponent(returnTo)}`);
        else if (session.user.profileComplete !== false) location.replace(returnTo);
        else setState({ step: 'form', name: session.user.name });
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
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    setBusy(true);
    setError('');
    try {
      await completeProfile(text('givenName'), text('familyName'));
      location.assign(returnTo);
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
      <h1>Completa il profilo</h1>
      <p className="auth-hint">
        Il tuo account Google non ci ha dato nome e cognome. Servono per i tuoi ordini e i
        biglietti.
      </p>
      {error && <Alert>{error}</Alert>}
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <div className="auth-names">
          <Field
            label="Nome"
            name="givenName"
            autoComplete="given-name"
            required
            maxLength={100}
            defaultValue={state.name}
          />
          <Field
            label="Cognome"
            name="familyName"
            autoComplete="family-name"
            required
            maxLength={100}
          />
        </div>
        <Button type="submit" disabled={busy}>
          Continua
        </Button>
      </form>
    </div>
  );
}
