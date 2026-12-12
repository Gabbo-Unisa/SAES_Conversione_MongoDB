import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Badge, Button, Dialog, Loading } from '@eventflow/ui';
import { api, queryClient, unwrap, type Schemas } from './api';
import { eventStaffOptions, invalidateEventList } from './event-queries';
import { EventFacts } from './event-summary';
import { ErrorMessage } from './feedback';
import { eventStates } from './staff-area';

export type EventSection = Schemas['PublicationCheck']['problems'][number]['section'] | 'staff';
type Props = {
  id: string;
  event: Schemas['OrganizerEvent'];
  /** Apre la parte dell'evento da completare o correggere. */
  onFix: (section: EventSection) => void;
};

/** Stato dell'evento, pubblicazione e sospensione della vendita. */
export function EventPublication({ id, event, onFix }: Props) {
  const [checking, setChecking] = useState(false);
  const publication = event.publication;
  const retryKey = useRef<{ attempt: number; key: string } | null>(null);
  const retry = useMutation({
    mutationFn: async () => {
      if (!publication) throw new Error('Pubblicazione non trovata.');
      if (retryKey.current?.attempt !== publication.attempt)
        retryKey.current = { attempt: publication.attempt, key: crypto.randomUUID() };
      return unwrap(
        await api.client.POST('/api/v1/organizations/{id}/events/{eventId}/publication/retry', {
          params: {
            path: { id, eventId: event.id },
            header: { 'Idempotency-Key': retryKey.current.key },
          },
          body: { expectedAttempt: publication.attempt },
        }),
      );
    },
    onSuccess: () => invalidateEventList(id),
  });
  const availability = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.client.PUT('/api/v1/organizations/{id}/events/{eventId}/availability', {
          params: { path: { id, eventId: event.id } },
          body: {
            paused: !publication?.desiredPaused,
            expectedVersion: publication?.commandVersion ?? 0,
          },
        }),
      ),
    onSuccess: () => invalidateEventList(id),
  });
  const pending = publication && publication.commandVersion > publication.acknowledgedVersion;
  return (
    <div aria-live="polite">
      <Badge>
        {publication?.state === 'FAILED'
          ? 'Pubblicazione rifiutata'
          : publication?.state === 'PROVISIONING'
            ? 'In preparazione per la pubblicazione'
            : eventStates[event.state]}
      </Badge>
      {publication?.state === 'PROVISIONING' && (
        <p className="muted">
          Sto preparando i posti per la vendita. L’evento comparirà nel catalogo dopo la conferma;
          puoi chiudere la pagina.
        </p>
      )}
      {!publication && <Button onClick={() => setChecking(true)}>Pubblica</Button>}
      {publication?.state === 'FAILED' && (
        <>
          <p>
            Non è stato possibile mettere in vendita i posti. Puoi correggere l’evento e ripetere la
            pubblicazione.
          </p>
          <Button disabled={retry.isPending} onClick={() => retry.mutate()}>
            Ripeti la pubblicazione
          </Button>
          <ErrorMessage error={retry.error} />
        </>
      )}
      {publication?.state === 'PUBLISHED' && event.state !== 'CONCLUSO' && (
        <>
          <p>
            {publication.acknowledgedPaused
              ? 'Vendita sospesa'
              : 'Vendita attiva secondo il calendario'}
          </p>
          {pending && (
            <p role="status">
              {publication.desiredPaused
                ? 'In attesa della conferma della sospensione…'
                : 'In attesa della conferma della ripresa…'}
            </p>
          )}
          <Button
            variant="secondary"
            disabled={availability.isPending}
            onClick={() => availability.mutate()}
          >
            {publication.desiredPaused ? 'Riprendi la vendita' : 'Sospendi la vendita'}
          </Button>
          <ErrorMessage error={availability.error} />
        </>
      )}
      <Dialog
        open={checking}
        onOpenChange={setChecking}
        title="Pubblica l’evento"
        description="Controlla i dati prima di confermare."
      >
        <PublicationCheck
          id={id}
          event={event}
          onFix={(section) => {
            setChecking(false);
            onFix(section);
          }}
          onPublished={() => setChecking(false)}
        />
      </Dialog>
    </div>
  );
}

const fixLabels: Record<EventSection, string> = {
  details: 'Modifica i dati',
  cover: 'Carica la locandina',
  sales: 'Configura la vendita',
  staff: 'Assegna lo staff',
};

/**
 * UC-EVT-04: prima i problemi da correggere, poi il riepilogo da confermare. La conferma porta la
 * revisione letta qui: se nel frattempo la bozza è cambiata (flusso 5a) si rifà il controllo.
 */
function PublicationCheck({ id, event, onFix, onPublished }: Props & { onPublished: () => void }) {
  const path = { id, eventId: event.id };
  const key = ['publication-check', id, event.id];
  const check = useQuery({
    queryKey: key,
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/organizations/{id}/events/{eventId}/publication', {
          params: { path },
        }),
      ),
    gcTime: 0,
  });
  const staff = useQuery(eventStaffOptions(id, event.id));
  const publish = useMutation({
    mutationFn: async (revision: number) =>
      unwrap(
        await api.client.POST('/api/v1/organizations/{id}/events/{eventId}/publication', {
          params: { path },
          body: { revision },
        }),
      ),
    onSuccess: async () => {
      await invalidateEventList(id);
      onPublished();
    },
    onError: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  if (check.isPending) return <Loading />;
  if (!check.data)
    return (
      <>
        <ErrorMessage error={check.error} />
        <Button onClick={() => void check.refetch()}>Riprova</Button>
      </>
    );
  const { problems, summary, revision } = check.data;
  if (!summary)
    return (
      <>
        <ErrorMessage error={publish.error} />
        <p>Per pubblicare l’evento manca ancora qualcosa:</p>
        <ul className="problem-list">
          {problems.map(({ section, message }) => (
            <li key={section + message}>
              <span>{message}</span>
              <Button variant="secondary" onClick={() => onFix(section)}>
                {fixLabels[section]}
              </Button>
            </li>
          ))}
        </ul>
      </>
    );
  return (
    <>
      <h3>{summary.title}</h3>
      <p>{summary.description}</p>
      <EventFacts event={{ ...summary, ticketCategories: summary.categories }} />
      {staff.data?.assigned.length === 0 && (
        <div className="notice">
          <p>
            Nessun addetto è assegnato a questo evento: senza staff nessuno può controllare i
            biglietti all’ingresso. Puoi assegnarlo adesso oppure dopo la pubblicazione.
          </p>
          <Button variant="secondary" onClick={() => onFix('staff')}>
            {fixLabels.staff}
          </Button>
        </div>
      )}
      {staff.isError && (
        <p className="notice">
          Non riesco a controllare se ci sono addetti assegnati: verificalo in «Staff dell’evento».
        </p>
      )}
      <p>
        <strong>L’evento pubblicato non torna in Bozza.</strong> Titolo, luogo, date, prezzi e posti
        restano fissati; potrai cambiare descrizione, categoria e locandina.
      </p>
      <ErrorMessage error={publish.error} />
      <div className="dialog-actions">
        <Button
          disabled={publish.isPending || check.isFetching}
          onClick={() => publish.mutate(revision)}
        >
          {publish.isPending ? 'Pubblicazione…' : 'Conferma e pubblica'}
        </Button>
      </div>
    </>
  );
}
