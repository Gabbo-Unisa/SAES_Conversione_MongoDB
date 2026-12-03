import { useMutation, useQuery } from '@tanstack/react-query';
import { Badge, Button, Loading, Select } from '@eventflow/ui';
import { formatLocalDateTime } from '@eventflow/ui/format';
import { api, queryClient, roles, unwrap, type Schemas } from './api';
import { ErrorMessage } from './feedback';
import { eventListOptions } from './event-queries';
import { Invitations } from './invitations';

export function Team({ id }: { id: string }) {
  const members = useQuery({
    queryKey: ['members', id],
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/organizations/{id}/members', { params: { path: { id } } }),
      ),
  });
  const events = useQuery(eventListOptions(id));
  return (
    <>
      <h3>Membri dell’organizzazione</h3>
      <p className="muted">
        Il gestore controlla gli accessi. Il collaboratore crea gli eventi. L’addetto lavora sugli
        eventi assegnati.
      </p>
      <ErrorMessage error={members.error} />
      <ErrorMessage error={events.error} />
      {members.isPending && <Loading />}
      <div className="member-list">
        {members.data?.members.map((member) => (
          <Member
            key={member.userSubject}
            id={id}
            member={member}
            events={events.data?.events ?? []}
          />
        ))}
      </div>
      <Invitations id={id} />
      <Audit id={id} />
    </>
  );
}

function Member({
  id,
  member,
  events,
}: {
  id: string;
  member: Schemas['Member'];
  events: Schemas['Draft'][];
}) {
  const params = { path: { id, user: member.userSubject } };
  const change = useMutation({
    mutationFn: async (role: Schemas['Role']) =>
      unwrap(
        await api.client.PATCH('/api/v1/organizations/{id}/members/{user}', {
          params,
          body: { role },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const remove = useMutation({
    mutationFn: async () =>
      unwrap(await api.client.DELETE('/api/v1/organizations/{id}/members/{user}', { params })),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const assign = useMutation({
    mutationFn: async ({ eventId, assigned }: { eventId: string; assigned: boolean }) =>
      unwrap(
        await api.client.PUT('/api/v1/organizations/{id}/members/{user}/events/{eventId}', {
          params: { path: { ...params.path, eventId } },
          body: { assigned },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['members', id] }),
  });
  const busy = change.isPending || remove.isPending || assign.isPending;
  return (
    <article className="member-card" aria-label={member.email}>
      <div className="member-row">
        <strong>{member.email}</strong>
        <Select
          label={`Ruolo di ${member.email}`}
          value={member.role}
          disabled={busy}
          onChange={(event) => {
            const role = event.target.value as Schemas['Role'];
            if (window.confirm(`Cambiare il ruolo di ${member.email} in «${roles[role]}»?`))
              change.mutate(role);
          }}
        >
          {Object.entries(roles).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <Button
          variant="danger"
          disabled={busy}
          onClick={() => {
            if (window.confirm(`Togliere ${member.email} dall’organizzazione?`)) remove.mutate();
          }}
        >
          Togli
        </Button>
      </div>
      <ErrorMessage error={change.error || remove.error || assign.error} />
      {member.role === 'STAFF' && (
        <fieldset className="assignments">
          <legend>Eventi assegnati</legend>
          {events.length === 0 && <p className="muted">Prima crea un evento.</p>}
          {events.map((event) => (
            <label key={event.id}>
              <input
                type="checkbox"
                disabled={busy}
                checked={
                  assign.isPending && assign.variables.eventId === event.id
                    ? assign.variables.assigned
                    : member.assignments.some((item) => item.eventId === event.id)
                }
                onChange={(changeEvent) =>
                  assign.mutate({ eventId: event.id, assigned: changeEvent.target.checked })
                }
              />
              {event.title}
            </label>
          ))}
        </fieldset>
      )}
    </article>
  );
}

const auditLabels: Record<string, string> = {
  'organization.created': 'Organizzazione creata',
  'organization.renamed': 'Nome cambiato',
  'membership.role_changed': 'Ruolo del membro cambiato',
  'membership.removed': 'Membro tolto',
  'invitation.created': 'Invito creato',
  'invitation.accepted': 'Invito accettato',
  'invitation.revoked': 'Invito revocato',
  'draft.created': 'Bozza creata',
  'draft.updated': 'Bozza aggiornata',
  'staff.assigned': 'Evento assegnato a un addetto',
  'staff.unassigned': 'Assegnazione tolta',
};
function Audit({ id }: { id: string }) {
  const audit = useQuery({
    queryKey: ['audit', id],
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/organizations/{id}/audit', { params: { path: { id } } }),
      ),
  });
  return (
    <details className="audit">
      <summary>Storico delle modifiche</summary>
      <ErrorMessage error={audit.error} />
      {audit.isPending && <Loading />}
      <ul>
        {audit.data?.entries.map((entry) => (
          <li key={entry.id}>
            <Badge>{formatLocalDateTime(entry.createdAt)}</Badge>{' '}
            {auditLabels[entry.action] ?? 'Accesso all’organizzazione cambiato'}
          </li>
        ))}
      </ul>
    </details>
  );
}
