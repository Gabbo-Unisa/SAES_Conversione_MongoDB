import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, Dialog, EmptyState, Field, Loading } from '@eventflow/ui';
import { api, queryClient, unwrap, type Schemas } from './api';
import { PlatformEventList } from './admin-events';
import { ErrorMessage } from './feedback';
import { CredentialsDialog, type IssuedCredentials } from './credentials';

const personName = z
  .string()
  .trim()
  .min(1, 'Campo obbligatorio')
  .max(100, 'Al massimo 100 caratteri');
const email = z.email('Indirizzo email non valido').max(254, 'Al massimo 254 caratteri');
const organizerName = z
  .string()
  .trim()
  .min(2, 'Almeno 2 caratteri')
  .max(100, 'Al massimo 100 caratteri');
const registration = z.object({
  name: organizerName,
  contactEmail: email,
  givenName: personName,
  familyName: personName,
  managerEmail: email,
});
const update = z.object({ name: organizerName, contactEmail: email });

const ORGANIZERS_KEY = 'admin-organizers';

/**
 * Gli organizzatori della piattaforma (UC-ADM-01): registrazione con il gestore, elenco con ricerca
 * per denominazione, modifica dei dati ed eventi pubblicati.
 */
export function AdminOrganizers({ initialSelected = null }: { initialSelected?: string | null }) {
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(initialSelected);
  const [registering, setRegistering] = useState(false);
  const [issued, setIssued] = useState<IssuedCredentials | null>(null);
  const list = useQuery({
    queryKey: [ORGANIZERS_KEY, search],
    queryFn: async () =>
      unwrap(
        await api.client.GET(
          '/api/v1/admin/organizers',
          search ? { params: { query: { q: search } } } : {},
        ),
      ),
  });
  const counts = useQuery({
    queryKey: ['admin-published-events'],
    queryFn: async () => unwrap(await api.client.GET('/api/v1/admin/published-events')),
  });
  const published = (id: string) =>
    counts.data?.organizations.find((item) => item.organizationId === id)?.publishedEvents ?? 0;
  const form = useForm({
    resolver: zodResolver(registration),
    defaultValues: { name: '', contactEmail: '', givenName: '', familyName: '', managerEmail: '' },
  });
  const register = useMutation({
    mutationFn: async (data: z.infer<typeof registration>) =>
      unwrap(
        await api.client.POST('/api/v1/admin/organizers', {
          body: {
            name: data.name,
            contactEmail: data.contactEmail,
            manager: {
              givenName: data.givenName,
              familyName: data.familyName,
              email: data.managerEmail,
            },
          },
        }),
      ),
    onSuccess: async (result) => {
      setRegistering(false);
      form.reset();
      setSelected(result.organizer.id);
      setIssued({
        person: `il gestore di «${result.organizer.name}»`,
        email: result.credentials.email,
        temporaryPassword: result.credentials.temporaryPassword,
      });
      await queryClient.invalidateQueries({ queryKey: [ORGANIZERS_KEY] });
    },
  });
  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(draft.trim());
  }
  const organizers = list.data?.organizers ?? [];
  const current = organizers.find((organizer) => organizer.id === selected);
  return (
    <>
      <div className="section-heading">
        <h2>Organizzatori</h2>
        <Button
          onClick={() => {
            register.reset();
            setRegistering(true);
          }}
        >
          Registra un organizzatore
        </Button>
      </div>
      <form className="admin-search" role="search" onSubmit={submitSearch}>
        <Field
          label="Cerca per denominazione"
          value={draft}
          maxLength={100}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button type="submit" variant="secondary">
          Cerca
        </Button>
      </form>
      <ErrorMessage error={list.error} />
      <ErrorMessage error={counts.error} />
      {list.isPending && <Loading />}
      {list.data && organizers.length === 0 && (
        <EmptyState title={search ? 'Nessun risultato' : 'Nessun organizzatore registrato'}>
          {search
            ? `Nessun organizzatore ha «${search}» nella denominazione.`
            : 'Registra il primo organizzatore con il pulsante in alto: riceverai le credenziali temporanee del suo gestore.'}
        </EmptyState>
      )}
      {organizers.length > 0 && (
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">Denominazione</th>
              <th scope="col">Email di contatto</th>
              <th scope="col">Gestore</th>
              <th scope="col">Eventi pubblicati</th>
            </tr>
          </thead>
          <tbody>
            {organizers.map((organizer) => (
              <tr key={organizer.id} className={organizer.id === selected ? 'selected' : undefined}>
                <td>
                  <button className="link-button" onClick={() => setSelected(organizer.id)}>
                    {organizer.name}
                  </button>
                </td>
                <td>{organizer.contactEmail}</td>
                <td>
                  {organizer.manager.givenName} {organizer.manager.familyName}
                  <div className="muted">{organizer.manager.email}</div>
                </td>
                <td>{counts.isPending ? '…' : published(organizer.id)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {current && (
        <OrganizerDetail
          key={current.id}
          organizer={current}
          publishedEvents={published(current.id)}
        />
      )}
      <Dialog
        open={registering}
        onOpenChange={setRegistering}
        title="Nuovo organizzatore"
        description="L’organizzatore e l’account del suo gestore nascono insieme. Il gestore riceve una password temporanea."
        wide
      >
        <form onSubmit={form.handleSubmit((data) => register.mutate(data))}>
          <Field
            label="Denominazione"
            maxLength={100}
            error={form.formState.errors.name?.message}
            {...form.register('name')}
          />
          <Field
            label="Email di contatto dell’organizzatore"
            type="email"
            maxLength={254}
            error={form.formState.errors.contactEmail?.message}
            {...form.register('contactEmail')}
          />
          <Field
            label="Nome del gestore"
            maxLength={100}
            autoComplete="off"
            error={form.formState.errors.givenName?.message}
            {...form.register('givenName')}
          />
          <Field
            label="Cognome del gestore"
            maxLength={100}
            autoComplete="off"
            error={form.formState.errors.familyName?.message}
            {...form.register('familyName')}
          />
          <Field
            label="Email del gestore"
            type="email"
            maxLength={254}
            autoComplete="off"
            error={form.formState.errors.managerEmail?.message}
            {...form.register('managerEmail')}
          />
          <ErrorMessage error={register.error} />
          <Button type="submit" disabled={register.isPending}>
            {register.isPending ? 'Registrazione…' : 'Registra'}
          </Button>
        </form>
      </Dialog>
      <CredentialsDialog credentials={issued} onClose={() => setIssued(null)} />
    </>
  );
}

function OrganizerDetail({
  organizer,
  publishedEvents,
}: {
  organizer: Schemas['Organizer'];
  publishedEvents: number;
}) {
  const [editing, setEditing] = useState(false);
  const form = useForm({
    resolver: zodResolver(update),
    defaultValues: { name: organizer.name, contactEmail: organizer.contactEmail },
  });
  const save = useMutation({
    mutationFn: async (body: z.infer<typeof update>) =>
      unwrap(
        await api.client.PATCH('/api/v1/admin/organizers/{organizerId}', {
          params: { path: { organizerId: organizer.id } },
          body,
        }),
      ),
    onSuccess: async () => {
      setEditing(false);
      await queryClient.invalidateQueries({ queryKey: [ORGANIZERS_KEY] });
    },
  });
  return (
    <section className="panel" aria-label={`Organizzatore ${organizer.name}`}>
      <div className="section-heading">
        <h3>{organizer.name}</h3>
        <Button
          variant="secondary"
          onClick={() => {
            form.reset({ name: organizer.name, contactEmail: organizer.contactEmail });
            save.reset();
            setEditing(true);
          }}
        >
          Modifica i dati
        </Button>
      </div>
      <dl className="organizer-data">
        <dt>Email di contatto</dt>
        <dd>{organizer.contactEmail}</dd>
        <dt>Gestore</dt>
        <dd>
          {organizer.manager.givenName} {organizer.manager.familyName} ({organizer.manager.email})
        </dd>
        <dt>Eventi pubblicati</dt>
        <dd>{publishedEvents}</dd>
        <dt>Registrato il</dt>
        <dd>{new Date(organizer.createdAt).toLocaleDateString('it-IT')}</dd>
      </dl>
      {publishedEvents > 0 && (
        <>
          <h4>Eventi pubblicati</h4>
          <PlatformEventList filters={{ organizerId: organizer.id }} />
        </>
      )}
      <Dialog
        open={editing}
        onOpenChange={setEditing}
        title="Dati dell’organizzatore"
        description="La nuova denominazione vale per tutti gli eventi dell’organizzatore."
      >
        <form onSubmit={form.handleSubmit((data) => save.mutate(data))}>
          <Field
            label="Denominazione"
            maxLength={100}
            error={form.formState.errors.name?.message}
            {...form.register('name')}
          />
          <Field
            label="Email di contatto"
            type="email"
            maxLength={254}
            error={form.formState.errors.contactEmail?.message}
            {...form.register('contactEmail')}
          />
          <ErrorMessage error={save.error} />
          <Button type="submit" disabled={save.isPending}>
            Salva
          </Button>
        </form>
      </Dialog>
    </section>
  );
}
