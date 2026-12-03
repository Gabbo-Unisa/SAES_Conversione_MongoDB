import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import { Badge, Button } from '@eventflow/ui';
import { api, unwrap, type Schemas } from './api';
import { invalidateEventList } from './event-queries';
import { ErrorMessage } from './feedback';

export function EventPublication({
  id,
  event,
  canEdit,
}: {
  id: string;
  event: Schemas['Draft'];
  canEdit: boolean;
}) {
  const publish = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.client.POST('/api/v1/organizations/{id}/events/{eventId}/publication', {
          params: { path: { id, eventId: event.id } },
          body: { revision: event.revision },
        }),
      ),
    onSuccess: () => invalidateEventList(id),
  });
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
          : publication?.state === 'PUBLISHED'
            ? 'Pubblicato'
            : publication
              ? 'In preparazione per la pubblicazione'
              : 'Bozza'}
      </Badge>
      {publication?.state === 'PROVISIONING' && (
        <p className="muted">
          Sto preparando i posti per la vendita. L’evento comparirà nel catalogo dopo la conferma;
          puoi chiudere la pagina.
        </p>
      )}
      {!publication && canEdit && (
        <Button disabled={publish.isPending} onClick={() => publish.mutate()}>
          Pubblica
        </Button>
      )}
      <ErrorMessage error={publish.error} />
      {publication?.state === 'FAILED' && (
        <>
          <p>
            Impossibile preparare la vendita. Contatta l’amministratore; risolto il problema potrai
            ripetere la pubblicazione.
          </p>
          {canEdit && (
            <Button disabled={retry.isPending} onClick={() => retry.mutate()}>
              Ripeti la pubblicazione
            </Button>
          )}
          <ErrorMessage error={retry.error} />
        </>
      )}
      {publication?.state === 'PUBLISHED' && (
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
          {canEdit && (
            <Button
              variant="secondary"
              disabled={availability.isPending}
              onClick={() => availability.mutate()}
            >
              {publication.desiredPaused ? 'Riprendi la vendita' : 'Sospendi la vendita'}
            </Button>
          )}
          <ErrorMessage error={availability.error} />
        </>
      )}
    </div>
  );
}
