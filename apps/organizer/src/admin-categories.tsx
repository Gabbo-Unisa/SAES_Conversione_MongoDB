import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Badge, Button, Dialog, EmptyState, Field, Loading } from '@eventflow/ui';
import { api, ApiRequestError, queryClient, unwrap, type Schemas } from './api';
import { ErrorMessage } from './feedback';

type Category = Schemas['EventCategory'];
const input = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Scrivi il nome della categoria')
    .max(60, 'Al massimo 60 caratteri'),
  description: z.string().trim().max(300, 'Al massimo 300 caratteri'),
});
const CATEGORIES_KEY = ['admin-categories'];
const refresh = () => queryClient.invalidateQueries({ queryKey: CATEGORIES_KEY });

/** UC-ADM-02: le categorie di evento della piattaforma. */
export function AdminCategories() {
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const list = useQuery({
    queryKey: CATEGORIES_KEY,
    queryFn: async () => unwrap(await api.client.GET('/api/v1/admin/categories')),
  });
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>Categorie di evento</h2>
          <p className="muted">
            Gli organizzatori scelgono tra le categorie attive. Se ne disattivi una, gli eventi già
            pubblicati la mantengono; le bozze che la usano dovranno sceglierne un’altra.
          </p>
        </div>
        <Button onClick={() => setEditing('new')}>Aggiungi una categoria</Button>
      </div>
      <ErrorMessage error={list.error} />
      {list.isPending && <Loading />}
      {list.data?.categories.length === 0 && (
        <EmptyState title="Nessuna categoria">
          Aggiungi la prima: senza categorie gli organizzatori non possono pubblicare eventi.
        </EmptyState>
      )}
      {!!list.data?.categories.length && (
        <div className="admin-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">Nome</th>
                <th scope="col">Stato</th>
                <th scope="col">Eventi pubblicati</th>
                <th scope="col">Azioni</th>
              </tr>
            </thead>
            <tbody>
              {list.data.categories.map((category) => (
                <CategoryRow
                  key={category.id}
                  category={category}
                  onEdit={() => setEditing(category)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title={editing === 'new' ? 'Nuova categoria' : 'Modifica la categoria'}
        description={
          editing === 'new'
            ? 'La categoria nasce attiva. Il nome deve essere unico, senza distinguere le maiuscole.'
            : 'Il nuovo nome vale subito per tutti gli eventi che usano la categoria.'
        }
      >
        {editing && (
          <CategoryForm
            key={editing === 'new' ? 'new' : editing.id}
            category={editing === 'new' ? null : editing}
            onSaved={() => setEditing(null)}
          />
        )}
      </Dialog>
    </>
  );
}

function CategoryForm({ category, onSaved }: { category: Category | null; onSaved: () => void }) {
  const form = useForm({
    resolver: zodResolver(input),
    defaultValues: { name: category?.name ?? '', description: category?.description ?? '' },
  });
  const save = useMutation({
    mutationFn: async (body: z.infer<typeof input>) =>
      unwrap(
        category
          ? await api.client.PATCH('/api/v1/admin/categories/{categoryId}', {
              params: { path: { categoryId: category.id } },
              body,
            })
          : await api.client.POST('/api/v1/admin/categories', { body }),
      ),
    onSuccess: async () => {
      await refresh();
      onSaved();
    },
  });
  return (
    <form onSubmit={form.handleSubmit((data) => save.mutate(data))}>
      <Field
        label="Nome"
        maxLength={60}
        error={form.formState.errors.name?.message}
        {...form.register('name')}
      />
      <label className="ef-field">
        <span>Descrizione (facoltativa)</span>
        <textarea rows={3} maxLength={300} {...form.register('description')} />
      </label>
      <ErrorMessage error={save.error} />
      <Button type="submit" disabled={save.isPending}>
        Salva
      </Button>
    </form>
  );
}

function CategoryRow({ category, onEdit }: { category: Category; onEdit: () => void }) {
  const params = { path: { categoryId: category.id } };
  const toggle = useMutation({
    mutationFn: async (active: boolean) =>
      unwrap(
        active
          ? await api.client.POST('/api/v1/admin/categories/{categoryId}/reactivate', { params })
          : await api.client.POST('/api/v1/admin/categories/{categoryId}/deactivate', { params }),
      ),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async () =>
      unwrap(await api.client.DELETE('/api/v1/admin/categories/{categoryId}', { params })),
    onSuccess: refresh,
    // Il numero di eventi può essere cambiato mentre la pagina era aperta.
    onError: refresh,
  });
  const busy = toggle.isPending || remove.isPending;
  const inUse =
    remove.error instanceof ApiRequestError && remove.error.problem.code === 'CATEGORY_IN_USE';
  return (
    <tr>
      <td>
        <strong>{category.name}</strong>
        {category.description && <div className="muted">{category.description}</div>}
      </td>
      <td>
        <Badge>{category.active ? 'Attiva' : 'Disattivata'}</Badge>
      </td>
      <td>{category.publishedEvents}</td>
      <td>
        <div className="row-actions">
          <Button
            variant="secondary"
            disabled={busy}
            aria-label={`Modifica ${category.name}`}
            onClick={onEdit}
          >
            Modifica
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            aria-label={`${category.active ? 'Disattiva' : 'Riattiva'} ${category.name}`}
            onClick={() => {
              remove.reset();
              toggle.mutate(!category.active);
            }}
          >
            {category.active ? 'Disattiva' : 'Riattiva'}
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            aria-label={`Elimina ${category.name}`}
            onClick={() => {
              if (
                window.confirm(
                  `Eliminare la categoria «${category.name}»? Le bozze che la usano dovranno sceglierne un’altra.`,
                )
              )
                remove.mutate();
            }}
          >
            Elimina
          </Button>
        </div>
        <ErrorMessage error={toggle.error ?? remove.error} />
        {inUse && category.active && (
          // UC-ADM-02, flusso 3d: se non si può eliminare, si propone di disattivare.
          <Button
            disabled={busy}
            onClick={() => {
              remove.reset();
              toggle.mutate(false);
            }}
          >
            Disattivala
          </Button>
        )}
      </td>
    </tr>
  );
}
