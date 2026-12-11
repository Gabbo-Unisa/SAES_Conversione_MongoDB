import { useMutation, useQuery } from '@tanstack/react-query';
import { Badge, Button, EmptyState, Loading } from '@eventflow/ui';
import { api, queryClient, unwrap, type Schemas } from './api';
import { ErrorMessage } from './feedback';
import { eventStates } from './staff-area';

type Member = Schemas['EventStaffMember'];
const fullName = (member: Member) => `${member.givenName} ${member.familyName}`;

/**
 * UC-STF-02: lo staff di un evento. Il gestore assegna gli addetti attivi e revoca le
 * assegnazioni (con effetto immediato). Per gli eventi conclusi l'elenco si può solo consultare.
 */
export function EventStaff({
  organizerId,
  eventId,
  onOpenTeam,
}: {
  organizerId: string;
  eventId: string;
  onOpenTeam: () => void;
}) {
  const key = ['event-staff', organizerId, eventId];
  const path = { organizerId, eventId };
  const staff = useQuery({
    queryKey: key,
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/organizations/{organizerId}/events/{eventId}/staff', {
          params: { path },
        }),
      ),
  });
  const change = useMutation({
    mutationFn: async ({ userId, assign }: { userId: string; assign: boolean }) => {
      const params = { params: { path: { ...path, userId } } };
      return unwrap(
        assign
          ? await api.client.PUT(
              '/api/v1/organizations/{organizerId}/events/{eventId}/staff/{userId}',
              params,
            )
          : await api.client.DELETE(
              '/api/v1/organizations/{organizerId}/events/{eventId}/staff/{userId}',
              params,
            ),
      );
    },
    onSuccess: (data) => queryClient.setQueryData(key, data),
  });
  if (staff.isPending) return <Loading />;
  if (!staff.data)
    return (
      <>
        <ErrorMessage error={staff.error} />
        <Button onClick={() => void staff.refetch()}>Riprova</Button>
      </>
    );
  const { event, assigned, available } = staff.data;
  const busy = change.isPending;
  return (
    <div className="event-staff">
      <p>
        <Badge>{eventStates[event.state]}</Badge>{' '}
        {event.readOnly
          ? 'L’evento è concluso: lo staff si può solo consultare.'
          : event.state === 'BOZZA'
            ? 'Gli addetti vedranno l’evento solo dopo la pubblicazione.'
            : 'Gli addetti assegnati controllano i biglietti ai varchi.'}
      </p>
      <ErrorMessage error={change.error} />
      <h4>Assegnati ({assigned.length})</h4>
      {assigned.length === 0 ? (
        <p className="muted">Nessun addetto assegnato a questo evento.</p>
      ) : (
        <ul className="staff-list">
          {assigned.map((member) => (
            <li key={member.userId}>
              <span>
                <strong>{fullName(member)}</strong> · {member.staffCode}
                {!member.active && <Badge>Disattivato</Badge>}
              </span>
              {!event.readOnly && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  aria-label={`Revoca l’assegnazione di ${fullName(member)}`}
                  onClick={() => change.mutate({ userId: member.userId, assign: false })}
                >
                  Revoca
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!event.readOnly && (
        <>
          <h4>Da assegnare ({available.length})</h4>
          {available.length === 0 && assigned.length === 0 ? (
            <EmptyState title="Nessun addetto attivo">
              Crea prima gli account dello staff.{' '}
              <Button variant="secondary" onClick={onOpenTeam}>
                Vai alla scheda Staff
              </Button>
            </EmptyState>
          ) : available.length === 0 ? (
            <p className="muted">Tutti gli addetti attivi sono già assegnati.</p>
          ) : (
            <ul className="staff-list">
              {available.map((member) => (
                <li key={member.userId}>
                  <span>
                    <strong>{fullName(member)}</strong> · {member.staffCode}
                  </span>
                  <Button
                    disabled={busy}
                    aria-label={`Assegna ${fullName(member)}`}
                    onClick={() => change.mutate({ userId: member.userId, assign: true })}
                  >
                    Assegna
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
