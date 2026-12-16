import { lazy, Suspense, useCallback, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, Badge, Button, Field, Loading } from '@eventflow/ui';
import { seatLabel } from '@eventflow/event-contracts';
import { api, ApiRequestError, newId, unwrap, type Schemas } from './api';
import { ErrorMessage } from './feedback';
import { eventStates } from './staff-area';
import { formatInZone } from './zone-time';

const Camera = lazy(() =>
  import('./check-in-camera').then(({ CheckInCamera }) => ({ default: CheckInCamera })),
);
const codePattern = /^[A-Za-z0-9_-]{32}$/;
const EVENT_REFRESH_MS = 30_000;
const results = {
  ADMITTED: 'Ingresso registrato',
  VALID: 'Biglietto valido',
  ALREADY_USED: 'Biglietto già utilizzato',
  WRONG_EVENT: 'Biglietto di un altro evento',
  INVALID_TICKET: 'Biglietto non trovato',
  WINDOW_CLOSED: 'Varchi chiusi in questo momento',
} satisfies Record<Schemas['CheckInResponse']['result'], string>;

const notAssigned = (error: unknown) =>
  error instanceof ApiRequestError && error.problem.code === 'NOT_ASSIGNED';
const retryable = (error: unknown) =>
  !!error && (!(error instanceof ApiRequestError) || error.problem.retryable);

/**
 * Controllo ingressi di un evento assegnato: verifica del biglietto (UC-ACS-02) e registrazione
 * dell'ingresso (UC-ACS-03). Se la registrazione resta senza risposta, «Ripeti la richiesta»
 * rimanda la stessa richiesta: il server non registra due volte e restituisce l'esito originale.
 */
export function CheckIn({ eventId, onLeave }: { eventId: string; onLeave: () => void }) {
  const event = useQuery({
    queryKey: ['assigned-event', eventId],
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/check-in/events/{eventId}', {
          params: { path: { eventId } },
        }),
      ),
    refetchInterval: EVENT_REFRESH_MS,
  });
  const [code, setCode] = useState('');
  const [camera, setCamera] = useState(false);
  // Il codice digitato a mano si può sbagliare: se non esiste, si invita a ricontrollarlo (UC-ACS-02, 6a).
  const [typed, setTyped] = useState(false);
  const [result, setResult] = useState<Schemas['CheckInResponse'] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const done = (response: Schemas['CheckInResponse']) => {
    setResult(response);
    input.current?.focus({ preventScroll: true });
  };
  const verify = useMutation({
    mutationFn: async (body: Schemas['TicketVerificationInput']) =>
      unwrap(await api.client.POST('/api/v1/check-in/verify', { body })),
    onSuccess: done,
    gcTime: 0,
  });
  const register = useMutation({
    mutationFn: async (body: Schemas['CheckInInput']) =>
      unwrap(await api.client.POST('/api/v1/check-in', { body })),
    onSuccess: (response) => {
      done(response);
      if (response.result === 'ADMITTED') setCode('');
    },
    gcTime: 0,
  });
  const busy = verify.isPending || register.isPending;
  const { mutate: check } = verify;
  const scanned = useCallback(
    (credential: string) => {
      if (!codePattern.test(credential)) return;
      setCamera(false);
      setCode(credential);
      setTyped(false);
      setResult(null);
      register.reset();
      check({ eventId, credential });
    },
    [eventId, check, register],
  );
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const credential = code.trim();
    if (busy || !codePattern.test(credential)) return;
    setResult(null);
    register.reset();
    check({ eventId, credential });
  }
  function admit() {
    const credential = code.trim();
    if (busy || !codePattern.test(credential)) return;
    setResult(null);
    verify.reset();
    // Il requestId nasce qui e resta lo stesso se la richiesta va ripetuta.
    register.mutate({ eventId, credential, requestId: newId() });
  }

  const lost = [event.error, verify.error, register.error].some(notAssigned);
  if (lost)
    return (
      <section className="check-in">
        <Alert>
          Non sei più assegnato a questo evento, oppure l’evento non è più aperto allo staff.
        </Alert>
        <Button onClick={onLeave}>Torna ai tuoi eventi</Button>
      </section>
    );
  if (event.isPending) return <Loading />;
  if (!event.data)
    return (
      <section className="check-in">
        <ErrorMessage error={event.error} />
        <Button onClick={onLeave}>Torna ai tuoi eventi</Button>
      </section>
    );
  const { timeZone, window } = event.data;
  const valid = codePattern.test(code.trim());
  return (
    <section className="check-in">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Controllo ingressi</p>
          <h3>{event.data.title}</h3>
          <p>
            {formatInZone(event.data.startsAt, timeZone)} ·{' '}
            {event.data.venueName ? `${event.data.venueName}, ` : ''}
            {event.data.address}, {event.data.city}
          </p>
          <Badge>{eventStates[event.data.state]}</Badge>
        </div>
        <Button variant="secondary" onClick={onLeave}>
          Torna ai tuoi eventi
        </Button>
      </div>
      {!window.open && (
        <Alert>
          Varchi chiusi. Aprono {formatInZone(window.opensAt, timeZone)} e chiudono{' '}
          {formatInZone(window.closesAt, timeZone)}.
        </Alert>
      )}
      <form onSubmit={submit}>
        <Field
          ref={input}
          label="Codice del biglietto"
          value={code}
          disabled={busy || !window.open}
          onChange={(change) => {
            setCode(change.target.value);
            setTyped(true);
            setResult(null);
          }}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="off"
        />
        <Button type="submit" variant="secondary" disabled={busy || !valid || !window.open}>
          Verifica il biglietto
        </Button>
        <Button disabled={busy || !valid || !window.open} onClick={admit}>
          Registra l’ingresso
        </Button>
        <Button
          variant="secondary"
          disabled={busy || !window.open}
          onClick={() => setCamera(!camera)}
        >
          {camera ? 'Spegni la fotocamera' : 'Leggi il QR con la fotocamera'}
        </Button>
      </form>
      {camera && window.open && (
        <Suspense fallback={<Loading />}>
          <Camera onCode={scanned} />
        </Suspense>
      )}
      {busy && <p role="status">In attesa della risposta del server…</p>}
      {verify.error && !notAssigned(verify.error) && <ErrorMessage error={verify.error} />}
      {register.error && !notAssigned(register.error) && (
        <Alert>
          {retryable(register.error)
            ? 'Nessuna risposta: non sappiamo se l’ingresso è stato registrato. Ripeti la richiesta: non verrà registrato due volte.'
            : register.error.message}
          {retryable(register.error) && register.variables && (
            <Button onClick={() => register.variables && register.mutate(register.variables)}>
              Ripeti la richiesta
            </Button>
          )}
        </Alert>
      )}
      {result && <Outcome result={result} timeZone={timeZone} typed={typed} />}
    </section>
  );
}

function Outcome({
  result,
  timeZone,
  typed,
}: {
  result: Schemas['CheckInResponse'];
  timeZone: string;
  typed: boolean;
}) {
  const good = result.result === 'ADMITTED' || result.result === 'VALID';
  return (
    <div role="status" className={`check-in-result${good ? ' check-in-admitted' : ''}`}>
      <strong>{results[result.result]}</strong>
      {result.result === 'INVALID_TICKET' && typed && (
        <p>Controlla il codice che hai scritto: potrebbe esserci un errore. Poi riprova.</p>
      )}
      {result.recovered && (
        <p>
          <Badge>Esito recuperato</Badge> La richiesta era già stata registrata: questo è l’esito
          originale.
        </p>
      )}
      {result.ticket && (
        <p>
          {result.ticket.categoryName} · {seatLabel(result.ticket)}
        </p>
      )}
      {result.entry && (
        <p>
          {result.result === 'ADMITTED' ? 'Registrato' : 'Ingresso già registrato'}{' '}
          <time dateTime={result.entry.at}>{formatInZone(result.entry.at, timeZone)}</time>{' '}
          dall’addetto <strong>{result.entry.staffCode}</strong>
        </p>
      )}
      {result.window && (
        <p>
          I varchi aprono {formatInZone(result.window.opensAt, timeZone)} e chiudono{' '}
          {formatInZone(result.window.closesAt, timeZone)}.
        </p>
      )}
    </div>
  );
}
