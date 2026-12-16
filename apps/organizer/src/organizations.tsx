import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, EmptyState, Loading } from '@eventflow/ui';
import { api, roles, unwrap } from './api';
import { ErrorMessage } from './feedback';
import { Events } from './events';
import { Team } from './team';
import { SalesStatistics } from './sales-statistics';
import { OrganizerOrders } from './organizer-orders';
import { StaffArea } from './staff-area';
import { OrganizerPage } from './organizer-page';

/**
 * L'organizzatore del gestore o dell'addetto. Gli organizzatori li registra l'amministratore della
 * piattaforma (UC-ADM-01) e il nome lo cambia lui: qui non si creano né si rinominano.
 */
export function Organizations({
  selected,
  onSelect,
}: {
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const list = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => unwrap(await api.client.GET('/api/v1/organizations')),
  });
  const activeId = selected ?? list.data?.organizations[0]?.id;
  return (
    <section className="workspace">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Il tuo organizzatore</p>
          <h1>Area organizzatori</h1>
        </div>
      </div>
      <ErrorMessage error={list.error} />
      {list.isPending && <Loading />}
      {list.data && list.data.organizations.length > 1 && (
        <div className="organization-tabs" aria-label="Organizzazioni">
          {list.data.organizations.map((org) => (
            <button
              className={org.id === activeId ? 'organization-tab active' : 'organization-tab'}
              aria-pressed={org.id === activeId}
              key={org.id}
              onClick={() => onSelect(org.id)}
            >
              <span>{org.name}</span>
              <Badge>{roles[org.role]}</Badge>
            </button>
          ))}
        </div>
      )}
      {list.data?.organizations.length === 0 && !selected && (
        <EmptyState title="Nessun organizzatore associato">
          Il tuo account non è il gestore né un addetto di un organizzatore. Gli organizzatori li
          registra l’amministratore della piattaforma, e il gestore crea gli account dello staff.
        </EmptyState>
      )}
      {activeId && <Organization key={activeId} id={activeId} />}
    </section>
  );
}

const managerSections = [
  { key: 'events', label: 'Eventi' },
  { key: 'orders', label: 'Ordini e biglietti' },
  { key: 'statistics', label: 'Statistiche' },
  { key: 'team', label: 'Staff' },
  { key: 'branding', label: 'Pagina e biglietti' },
] as const;
type Section = (typeof managerSections)[number]['key'];

function Organization({ id }: { id: string }) {
  const org = useQuery({
    queryKey: ['organization', id],
    queryFn: async () =>
      unwrap(await api.client.GET('/api/v1/organizations/{id}', { params: { path: { id } } })),
  });
  const [tab, setTab] = useState<Section>('events');
  // L’evento scelto dalla sua scheda per le statistiche; dal menu si vedono tutti.
  const [salesEvent, setSalesEvent] = useState('');
  if (org.isPending) return <Loading />;
  if (org.error || !org.data) return <ErrorMessage error={org.error} />;
  // L'addetto ha una sola area: gli eventi a cui è assegnato.
  const sections = org.data.role === 'OWNER' ? managerSections : [];
  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <h2>{org.data.name}</h2>
          <Badge>{roles[org.data.role]}</Badge>
        </div>
      </div>
      <nav className="section-tabs" aria-label="Sezioni dell’organizzatore">
        {sections.map(({ key, label }) => (
          <Button
            key={key}
            variant={tab === key ? 'primary' : 'secondary'}
            onClick={() => {
              setSalesEvent('');
              setTab(key);
            }}
          >
            {label}
          </Button>
        ))}
      </nav>
      {org.data.role === 'STAFF' ? (
        // L'addetto lavora solo con gli eventi assegnati, serviti da Ticket (UC-ACS-01).
        <StaffArea />
      ) : tab === 'orders' ? (
        <OrganizerOrders key={id} id={id} />
      ) : tab === 'statistics' ? (
        <SalesStatistics key={id} id={id} eventId={salesEvent} />
      ) : tab === 'team' ? (
        <Team />
      ) : tab === 'branding' ? (
        <OrganizerPage key={id} id={id} />
      ) : (
        <Events
          id={id}
          onOpenTeam={() => setTab('team')}
          onOpenSales={(eventId) => {
            setSalesEvent(eventId);
            setTab('statistics');
          }}
        />
      )}
    </section>
  );
}
