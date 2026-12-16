'use client';

import { useEffect, useState } from 'react';
import { createApiClient } from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import { IdentityError, linkGoogle } from './identity-api';

type State = { step: 'loading' } | { step: 'ready' } | { step: 'error'; message: string };

/**
 * UC-ACC-03, flusso 5b: l'email di Google è già di un account Cliente. Dopo la password di
 * quell'account, il cliente conferma il collegamento. Se annulla, l'accesso resta valido e Google
 * non viene collegato.
 */
export function GoogleLink({ returnTo, failed }: { returnTo: string; failed: boolean }) {
  const [state, setState] = useState<State>({ step: 'loading' });
  const [error, setError] = useState(
    failed
      ? 'Il collegamento non è riuscito. L’account Google deve avere la stessa email di questo account.'
      : '',
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    createApiClient()
      .getSession()
      .then((session) => {
        // Senza sessione non c'è un account da collegare: si torna all'accesso con la password.
        if (!session.user)
          location.replace(
            `/accedi?returnTo=${encodeURIComponent(`/collega-google?returnTo=${encodeURIComponent(returnTo)}`)}`,
          );
        else setState({ step: 'ready' });
      })
      .catch(() =>
        setState({
          step: 'error',
          message: 'Impossibile verificare l’account. Ricarica la pagina.',
        }),
      );
  }, [returnTo]);

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await linkGoogle(returnTo);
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
      <h1>Collega Google al tuo account</h1>
      <p className="auth-hint">
        Esiste già un account con l’email del tuo account Google, e hai appena fatto l’accesso con
        la sua password. Vuoi collegare Google? In seguito potrai accedere anche con Google. Se non
        lo colleghi, resti comunque dentro.
      </p>
      {error && <Alert>{error}</Alert>}
      <div className="row-actions">
        <Button disabled={busy} onClick={() => void confirm()}>
          {busy ? 'Collegamento…' : 'Collega Google'}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => location.assign(returnTo)}>
          No, continua senza collegare
        </Button>
      </div>
    </div>
  );
}
