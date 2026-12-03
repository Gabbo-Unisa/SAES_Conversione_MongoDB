import { lazy, Suspense, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, Dialog, EmptyState, Field, Loading } from '@eventflow/ui';
import { api, unwrap, type Schemas } from './api';
import { ErrorMessage } from './feedback';
import { EventCover } from './event-cover';
import { eventListOptions, invalidateEventList } from './event-queries';
import { EventPublication } from './event-publication';
const EventConfiguration = lazy(() =>
  import('./event-configuration').then((module) => ({ default: module.EventConfiguration })),
);
const CheckIn = lazy(() => import('./check-in').then(({ CheckIn }) => ({ default: CheckIn })));

const input = z.object({
  title: z.string().trim().min(2, 'Almeno 2 caratteri').max(160, 'Al massimo 160 caratteri'),
  description: z.string().trim().max(5000),
});
export function Events({ id, role }: { id: string; role: Schemas['Role'] }) {
  const events = useQuery(eventListOptions(id));
  const [editing, setEditing] = useState<Schemas['Draft'] | 'new' | null>(null);
  const [configuring, setConfiguring] = useState<Schemas['Draft'] | null>(null);
  const [cover, setCover] = useState<Schemas['Draft'] | null>(null);
  const [admission, setAdmission] = useState<Schemas['Draft'] | null>(null);
  const form = useForm({
    resolver: zodResolver(input),
    defaultValues: { title: '', description: '' },
  });
  const save = useMutation({
    mutationFn: async (body: z.infer<typeof input>) =>
      editing && editing !== 'new'
        ? unwrap(
            await api.client.PATCH('/api/v1/organizations/{id}/events/{eventId}', {
              params: { path: { id, eventId: editing.id } },
              body,
            }),
          )
        : unwrap(
            await api.client.POST('/api/v1/organizations/{id}/events', {
              params: { path: { id } },
              body,
            }),
          ),
    onSuccess: async () => {
      setEditing(null);
      await invalidateEventList(id);
    },
  });
  const canEdit = role !== 'STAFF';
  function edit(draft: Schemas['Draft'] | 'new') {
    save.reset();
    form.reset(draft === 'new' ? { title: '', description: '' } : draft);
    setEditing(draft);
  }
  return (
    <>
      <div className="section-heading">
        <div>
          <h3>Eventi</h3>
          <p className="muted">
            {canEdit
              ? 'Salva l’idea del tuo prossimo evento.'
              : 'Vedi solo gli eventi che ti sono stati assegnati.'}
          </p>
        </div>
        {canEdit && <Button onClick={() => edit('new')}>Nuovo evento</Button>}
      </div>
      <ErrorMessage error={events.error} />
      {events.isPending && <Loading />}
      {events.data?.events.length === 0 && (
        <EmptyState title="Ancora nessun evento">
          {canEdit
            ? 'Crea la prima bozza: aggiungi nome e descrizione.'
            : 'Chiedi al gestore di assegnarti un evento.'}
        </EmptyState>
      )}
      <div className="event-grid">
        {events.data?.events.map((event) => (
          <article className="event-card" key={event.id}>
            {event.coverId && (
              <img
                className="cover-preview"
                loading="lazy"
                src={`/api/v1/organizations/${id}/events/${event.id}/cover?v=${event.coverId}`}
                alt={`Locandina: ${event.title}`}
              />
            )}
            <EventPublication id={id} event={event} canEdit={canEdit} />
            <h3>{event.title}</h3>
            <p>{event.description || 'Descrizione non ancora aggiunta.'}</p>
            {event.publication?.state === 'PUBLISHED' && (
              <Button variant="secondary" onClick={() => setAdmission(event)}>
                Controllo ingressi
              </Button>
            )}
            {canEdit && (
              <Button variant="secondary" onClick={() => setCover(event)}>
                Locandina
              </Button>
            )}
            {canEdit && (
              <Button
                variant="secondary"
                disabled={!!event.publication}
                onClick={() => setConfiguring(event)}
              >
                Configura la vendita
              </Button>
            )}
            {canEdit && (
              <Button variant="secondary" onClick={() => edit(event)}>
                Modifica
              </Button>
            )}
          </article>
        ))}
      </div>
      <Dialog
        open={editing !== null}
        onOpenChange={(value) => {
          if (!value) setEditing(null);
        }}
        title={editing === 'new' ? 'Nuovo evento' : 'Modifica l’evento'}
        description={
          editing !== 'new' && editing?.publication
            ? 'La descrizione verrà aggiornata nella pagina pubblica dell’evento.'
            : 'La bozza è visibile solo alla tua organizzazione.'
        }
      >
        <form onSubmit={form.handleSubmit((data) => save.mutate(data))}>
          <Field
            label="Nome dell’evento"
            readOnly={editing !== 'new' && !!editing?.publication}
            maxLength={160}
            error={form.formState.errors.title?.message}
            {...form.register('title')}
          />
          <label className="ef-field">
            <span>Descrizione</span>
            <textarea rows={5} maxLength={5000} {...form.register('description')} />
          </label>
          <ErrorMessage error={save.error} />
          <Button type="submit" disabled={save.isPending}>
            {editing !== 'new' && editing?.publication ? 'Salva la descrizione' : 'Salva la bozza'}
          </Button>
        </form>
      </Dialog>
      <Dialog
        open={admission !== null}
        onOpenChange={(open) => {
          if (!open) setAdmission(null);
        }}
        title="Controllo ingressi"
        description={admission ? admission.title : 'Verifica dei biglietti'}
      >
        {admission && (
          <Suspense fallback={<Loading />}>
            <CheckIn key={admission.id} organizationId={id} eventId={admission.id} />
          </Suspense>
        )}
      </Dialog>
      <Dialog
        open={cover !== null}
        onOpenChange={(open) => {
          if (!open) setCover(null);
        }}
        title="Locandina dell’evento"
        description="Immagine statica JPEG, PNG o WebP, fino a 5 MiB e 16 megapixel."
      >
        {cover && <EventCover id={id} event={cover} onSaved={() => setCover(null)} />}
      </Dialog>
      <Dialog
        wide
        open={configuring !== null}
        onOpenChange={(open) => {
          if (!open) setConfiguring(null);
        }}
        title="Impostazioni di vendita"
        description="Compila date, prezzi e mappa dei posti. Le impostazioni restano nella bozza."
      >
        {configuring && (
          <Suspense fallback={<Loading />}>
            <EventConfiguration
              key={configuring.id}
              id={id}
              event={configuring}
              onSaved={() => setConfiguring(null)}
            />
          </Suspense>
        )}
      </Dialog>
    </>
  );
}
