import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Badge, Button, Dialog, EmptyState, Field, Loading } from '@eventflow/ui';
import { api, queryClient, unwrap, type Schemas } from './api';
import { ErrorMessage } from './feedback';
import { CredentialsDialog, type IssuedCredentials } from './credentials';

const personName = z
  .string()
  .trim()
  .min(1, 'Campo obbligatorio')
  .max(100, 'Al massimo 100 caratteri');
const staffInput = z.object({
  givenName: personName,
  familyName: personName,
  email: z.email('Indirizzo email non valido').max(254, 'Al massimo 254 caratteri'),
});
const renameInput = staffInput.pick({ givenName: true, familyName: true });

const STAFF_KEY = ['staff'];

/**
 * Lo staff dell'organizzatore (UC-STF-01). Gli account li gestisce Identity; le assegnazioni agli
 * eventi (UC-STF-02) si fanno dal pulsante «Staff dell’evento» della scheda Eventi (Ticket).
 */
export function Team() {
  const staff = useQuery({
    queryKey: STAFF_KEY,
    queryFn: async () => unwrap(await api.client.GET('/api/v1/staff')),
  });
  const [adding, setAdding] = useState(false);
  const [issued, setIssued] = useState<IssuedCredentials | null>(null);
  const form = useForm({
    resolver: zodResolver(staffInput),
    defaultValues: { givenName: '', familyName: '', email: '' },
  });
  const create = useMutation({
    mutationFn: async (body: z.infer<typeof staffInput>) =>
      unwrap(await api.client.POST('/api/v1/staff', { body })),
    onSuccess: async (result) => {
      setAdding(false);
      form.reset();
      setIssued({
        person: `${result.member.givenName} ${result.member.familyName}`,
        email: result.credentials.email,
        temporaryPassword: result.credentials.temporaryPassword,
        staffCode: result.member.staffCode,
      });
      await queryClient.invalidateQueries({ queryKey: STAFF_KEY });
    },
  });
  return (
    <>
      <div className="section-heading">
        <div>
          <h3>Staff dell’organizzatore</h3>
          <p className="muted">
            Gli addetti controllano i biglietti agli ingressi degli eventi a cui li assegni (dalla
            scheda Eventi, pulsante «Staff dell’evento»). Gli account non si cancellano: si
            disattivano e si riattivano, con lo stesso codice.
          </p>
        </div>
        <Button
          onClick={() => {
            create.reset();
            setAdding(true);
          }}
        >
          Aggiungi un addetto
        </Button>
      </div>
      <ErrorMessage error={staff.error} />
      {staff.isPending && <Loading />}
      {staff.data?.staff.length === 0 && (
        <EmptyState title="Nessun addetto">
          Aggiungi il primo addetto: riceverà un codice e una password temporanea.
        </EmptyState>
      )}
      <div className="member-list">
        {staff.data?.staff.map((person) => (
          <StaffCard key={person.userId} person={person} />
        ))}
      </div>
      <Dialog
        open={adding}
        onOpenChange={setAdding}
        title="Nuovo addetto"
        description="Il sistema crea l’account con un codice univoco e una password temporanea."
      >
        <form onSubmit={form.handleSubmit((data) => create.mutate(data))}>
          <Field
            label="Nome"
            maxLength={100}
            autoComplete="off"
            error={form.formState.errors.givenName?.message}
            {...form.register('givenName')}
          />
          <Field
            label="Cognome"
            maxLength={100}
            autoComplete="off"
            error={form.formState.errors.familyName?.message}
            {...form.register('familyName')}
          />
          <Field
            label="Email"
            type="email"
            maxLength={254}
            autoComplete="off"
            error={form.formState.errors.email?.message}
            {...form.register('email')}
          />
          <ErrorMessage error={create.error} />
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? 'Creazione…' : 'Crea l’account'}
          </Button>
        </form>
      </Dialog>
      <CredentialsDialog credentials={issued} onClose={() => setIssued(null)} />
    </>
  );
}

function StaffCard({ person }: { person: Schemas['StaffMember'] }) {
  const [editing, setEditing] = useState(false);
  const form = useForm({
    resolver: zodResolver(renameInput),
    defaultValues: { givenName: person.givenName, familyName: person.familyName },
  });
  const path = { userId: person.userId };
  const refresh = () => queryClient.invalidateQueries({ queryKey: STAFF_KEY });
  const rename = useMutation({
    mutationFn: async (body: z.infer<typeof renameInput>) =>
      unwrap(await api.client.PATCH('/api/v1/staff/{userId}', { params: { path }, body })),
    onSuccess: async () => {
      setEditing(false);
      await refresh();
    },
  });
  const toggle = useMutation({
    mutationFn: async (active: boolean) =>
      unwrap(
        active
          ? await api.client.POST('/api/v1/staff/{userId}/reactivate', { params: { path } })
          : await api.client.POST('/api/v1/staff/{userId}/deactivate', { params: { path } }),
      ),
    onSuccess: refresh,
  });
  const fullName = `${person.givenName} ${person.familyName}`;
  const busy = rename.isPending || toggle.isPending;
  return (
    <article className="member-card" aria-label={fullName}>
      <div className="member-row">
        <div>
          <strong>{fullName}</strong> <Badge>{person.staffCode}</Badge>{' '}
          <Badge>{person.active ? 'Attivo' : 'Disattivato'}</Badge>
          <div className="muted">{person.email}</div>
        </div>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => {
            form.reset({ givenName: person.givenName, familyName: person.familyName });
            rename.reset();
            setEditing(true);
          }}
        >
          Modifica
        </Button>
        {person.active ? (
          <Button
            variant="danger"
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  `Disattivare ${fullName}? Non potrà più accedere e verrà tolto dagli eventi non ancora conclusi.`,
                )
              )
                toggle.mutate(false);
            }}
          >
            Disattiva
          </Button>
        ) : (
          <Button variant="secondary" disabled={busy} onClick={() => toggle.mutate(true)}>
            Riattiva
          </Button>
        )}
      </div>
      <ErrorMessage error={toggle.error} />
      <Dialog
        open={editing}
        onOpenChange={setEditing}
        title="Modifica l’addetto"
        description="Si cambiano solo nome e cognome: email e codice restano gli stessi."
      >
        <form onSubmit={form.handleSubmit((data) => rename.mutate(data))}>
          <Field
            label="Nome"
            maxLength={100}
            error={form.formState.errors.givenName?.message}
            {...form.register('givenName')}
          />
          <Field
            label="Cognome"
            maxLength={100}
            error={form.formState.errors.familyName?.message}
            {...form.register('familyName')}
          />
          <ErrorMessage error={rename.error} />
          <Button type="submit" disabled={rename.isPending}>
            Salva
          </Button>
        </form>
      </Dialog>
    </article>
  );
}
