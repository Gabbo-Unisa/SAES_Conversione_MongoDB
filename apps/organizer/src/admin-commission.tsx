import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Field, Loading } from '@eventflow/ui';
import { formatLocalDateTime } from '@eventflow/ui/format';
import { api, queryClient, unwrap } from './api';
import { ErrorMessage } from './feedback';
import { formatBasisPoints, parseBasisPoints } from './percent';

const COMMISSION_KEY = ['admin-commission'];

/** UC-ADM-03: l'aliquota della commissione della piattaforma e il suo storico. */
export function AdminCommission() {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  /** L'aliquota scritta, in attesa della conferma esplicita. */
  const [confirming, setConfirming] = useState<number | null>(null);
  const commission = useQuery({
    queryKey: COMMISSION_KEY,
    queryFn: async () => unwrap(await api.client.GET('/api/v1/admin/commission')),
  });
  const change = useMutation({
    mutationFn: async (body: { basisPoints: number; expectedVersion: number }) =>
      unwrap(await api.client.POST('/api/v1/admin/commission', { body })),
    onSuccess: (data) => {
      queryClient.setQueryData(COMMISSION_KEY, data);
      setText('');
    },
    // Forse l'ha appena cambiata un altro amministratore: si rilegge il valore attuale.
    onError: () => queryClient.invalidateQueries({ queryKey: COMMISSION_KEY }),
    onSettled: () => setConfirming(null),
  });
  if (commission.isPending) return <Loading />;
  if (!commission.data)
    return (
      <>
        <ErrorMessage error={commission.error} />
        <Button onClick={() => void commission.refetch()}>Riprova</Button>
      </>
    );
  const { basisPoints, version, history } = commission.data;
  function submit(event: FormEvent) {
    event.preventDefault();
    change.reset();
    try {
      const value = parseBasisPoints(text);
      const same = value === basisPoints;
      setProblem(same ? 'È già l’aliquota in vigore: indica un valore diverso.' : '');
      setConfirming(same ? null : value);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Controlla il valore.');
    }
  }
  return (
    <>
      <h2>Commissione della piattaforma</h2>
      <p className="muted">
        La percentuale dell’importo di ogni ordine che resta alla piattaforma. Il resto è il ricavo
        netto dell’organizzatore.
      </p>
      <p>
        Aliquota in vigore: <strong>{formatBasisPoints(basisPoints)}</strong>
      </p>
      <form className="commission-form" onSubmit={submit}>
        <Field
          label="Nuova aliquota, in percentuale"
          inputMode="decimal"
          placeholder="Per esempio 7,5"
          required
          value={text}
          error={problem || undefined}
          disabled={confirming !== null}
          onChange={(event) => {
            setText(event.target.value);
            setProblem('');
          }}
        />
        {confirming === null && <Button type="submit">Cambia l’aliquota</Button>}
      </form>
      {confirming !== null && (
        <div className="notice" role="group" aria-label="Conferma della nuova aliquota">
          <p>
            Passare dal {formatBasisPoints(basisPoints)} al{' '}
            <strong>{formatBasisPoints(confirming)}</strong>? La nuova aliquota vale per i pagamenti
            confermati da adesso in poi. Gli ordini già pagati conservano la loro e i prezzi dei
            biglietti non cambiano.
          </p>
          <div className="row-actions">
            <Button
              disabled={change.isPending}
              onClick={() => change.mutate({ basisPoints: confirming, expectedVersion: version })}
            >
              Conferma la nuova aliquota
            </Button>
            <Button
              variant="secondary"
              disabled={change.isPending}
              onClick={() => setConfirming(null)}
            >
              Annulla
            </Button>
          </div>
        </div>
      )}
      <ErrorMessage error={change.error} />
      {change.isSuccess && <p role="status">Nuova aliquota salvata.</p>}
      <h3>Storico</h3>
      <div className="admin-scroll">
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">Data e ora</th>
              <th scope="col">Amministratore</th>
              <th scope="col">Prima</th>
              <th scope="col">Dopo</th>
            </tr>
          </thead>
          <tbody>
            {history.map((entry) => (
              <tr key={entry.version}>
                <td>{formatLocalDateTime(entry.at)}</td>
                <td>{entry.changedBy ?? 'Aliquota iniziale'}</td>
                <td>
                  {entry.previousBasisPoints === null
                    ? '—'
                    : formatBasisPoints(entry.previousBasisPoints)}
                </td>
                <td>{formatBasisPoints(entry.basisPoints)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
