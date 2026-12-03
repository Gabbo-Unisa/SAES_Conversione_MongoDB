import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Badge, Button, Dialog, EmptyState, Field, Loading } from '@eventflow/ui';
import { api, queryClient, roles, unwrap } from './api';
import { ErrorMessage } from './feedback';
import { Events } from './events';
import { Team } from './team';
import { SalesStatistics } from './sales-statistics';
import { OrderRefunds } from './order-refunds';

const input = z.object({
  name: z.string().trim().min(2, 'Almeno 2 caratteri').max(100, 'Al massimo 100 caratteri'),
});

export function Organizations({
  selected,
  onSelect,
}: {
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const list = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => unwrap(await api.client.GET('/api/v1/organizations')),
  });
  const form = useForm({ resolver: zodResolver(input), defaultValues: { name: '' } });
  const create = useMutation({
    mutationFn: async (body: z.infer<typeof input>) =>
      unwrap(await api.client.POST('/api/v1/organizations', { body })),
    onSuccess: async (org) => {
      setOpen(false);
      form.reset();
      onSelect(org.id);
      await queryClient.invalidateQueries({ queryKey: ['organizations'] });
    },
  });
  const activeId = selected ?? list.data?.organizations[0]?.id;
  return (
    <section className="workspace">
      <div className="section-heading">
        <div>
          <p className="eyebrow">La tua organizzazione</p>
          <h1>Organizzazioni</h1>
        </div>
        <Button
          onClick={() => {
            create.reset();
            setOpen(true);
          }}
        >
          Crea un’organizzazione
        </Button>
      </div>
      <ErrorMessage error={list.error} />
      {list.isPending && <Loading />}
      {list.data && (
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
        <EmptyState title="Inizia dalla tua organizzazione">
          Crea un’organizzazione, invita i membri e salva il primo evento.
        </EmptyState>
      )}
      {activeId && <Organization key={activeId} id={activeId} />}
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Nuova organizzazione"
        description="Ne diventerai il gestore e potrai invitare i membri."
      >
        <form onSubmit={form.handleSubmit((data) => create.mutate(data))}>
          <Field
            label="Nome dell’organizzazione"
            maxLength={100}
            error={form.formState.errors.name?.message}
            {...form.register('name')}
          />
          <ErrorMessage error={create.error} />
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? 'Creazione…' : 'Crea'}
          </Button>
        </form>
      </Dialog>
    </section>
  );
}

function Organization({ id }: { id: string }) {
  const org = useQuery({
    queryKey: ['organization', id],
    queryFn: async () =>
      unwrap(await api.client.GET('/api/v1/organizations/{id}', { params: { path: { id } } })),
  });
  const [tab, setTab] = useState<'events' | 'team' | 'statistics' | 'orders'>('events');
  const [editing, setEditing] = useState(false);
  const form = useForm({ resolver: zodResolver(input), defaultValues: { name: '' } });
  const rename = useMutation({
    mutationFn: async (body: z.infer<typeof input>) =>
      unwrap(
        await api.client.PATCH('/api/v1/organizations/{id}', { params: { path: { id } }, body }),
      ),
    onSuccess: async () => {
      setEditing(false);
      await queryClient.invalidateQueries();
    },
  });
  if (org.isPending) return <Loading />;
  if (org.error || !org.data) return <ErrorMessage error={org.error} />;
  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <h2>{org.data.name}</h2>
          <Badge>{roles[org.data.role]}</Badge>
        </div>
        {org.data.role === 'OWNER' && (
          <Button
            variant="secondary"
            onClick={() => {
              form.reset({ name: org.data.name });
              rename.reset();
              setEditing(true);
            }}
          >
            Rinomina
          </Button>
        )}
      </div>
      <nav className="section-tabs" aria-label="Sezioni dell’organizzazione">
        {org.data.role !== 'STAFF' && (
          <Button
            variant={tab === 'orders' ? 'primary' : 'secondary'}
            onClick={() => setTab('orders')}
          >
            Ordini
          </Button>
        )}
        {org.data.role !== 'STAFF' && (
          <Button
            variant={tab === 'statistics' ? 'primary' : 'secondary'}
            onClick={() => setTab('statistics')}
          >
            Statistiche
          </Button>
        )}
        <Button
          variant={tab === 'events' ? 'primary' : 'secondary'}
          onClick={() => setTab('events')}
        >
          Eventi
        </Button>
        {org.data.role === 'OWNER' && (
          <Button variant={tab === 'team' ? 'primary' : 'secondary'} onClick={() => setTab('team')}>
            Membri
          </Button>
        )}
      </nav>
      {tab === 'orders' && org.data.role !== 'STAFF' ? (
        <OrderRefunds key={id} id={id} />
      ) : tab === 'statistics' && org.data.role !== 'STAFF' ? (
        <SalesStatistics key={id} id={id} />
      ) : tab === 'team' && org.data.role === 'OWNER' ? (
        <Team id={id} />
      ) : (
        <Events id={id} role={org.data.role} />
      )}
      <Dialog
        open={editing}
        onOpenChange={setEditing}
        title="Nome dell’organizzazione"
        description="Il nuovo nome sarà visibile a tutti i membri."
      >
        <form onSubmit={form.handleSubmit((data) => rename.mutate(data))}>
          <Field
            label="Nome"
            error={form.formState.errors.name?.message}
            {...form.register('name')}
          />
          <ErrorMessage error={rename.error} />
          <Button type="submit" disabled={rename.isPending}>
            Salva
          </Button>
        </form>
      </Dialog>
    </section>
  );
}
