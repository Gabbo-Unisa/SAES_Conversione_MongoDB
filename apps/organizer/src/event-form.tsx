import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, Field, Loading, Select } from '@eventflow/ui';
import { api, unwrap, type Schemas } from './api';
import { activeCategoriesOptions, invalidateEventList } from './event-queries';
import { ErrorMessage } from './feedback';
import { SaleChangeNote, settleSaleChange } from './sale-change';

const input = z.object({
  title: z.string().trim().min(2, 'Almeno 2 caratteri').max(160, 'Al massimo 160 caratteri'),
  description: z.string().trim().max(5000),
  categoryId: z.string(),
});
type Category = { id: string; name: string };
type Props = {
  id: string;
  event: Schemas['OrganizerEvent'] | null;
  onSaved: (event: Schemas['OrganizerEventDetail']) => void;
};

/** UC-EVT-02, passo 2: la categoria scelta può essere stata disattivata o eliminata. */
export function categoryProblem(event: Schemas['OrganizerEvent'] | null) {
  if (!event || event.state !== 'BOZZA' || !event.categoryId || event.category?.active) return null;
  return 'La categoria scelta non è più disponibile: per pubblicare l’evento scegline un’altra.';
}

/** Titolo, descrizione e categoria: evento nuovo (UC-EVT-01) o già esistente (UC-EVT-02). */
export function EventForm(props: Props) {
  const categories = useQuery(activeCategoriesOptions);
  if (categories.isPending) return <Loading />;
  if (!categories.data)
    return (
      <>
        <ErrorMessage error={categories.error} />
        <Button onClick={() => void categories.refetch()}>Riprova</Button>
      </>
    );
  return <DetailsForm {...props} categories={categories.data.categories} />;
}

function DetailsForm({ id, event, onSaved, categories }: Props & { categories: Category[] }) {
  const current = event?.category;
  const form = useForm({
    resolver: zodResolver(input),
    defaultValues: {
      title: event?.title ?? '',
      description: event?.description ?? '',
      // Una categoria eliminata non c'è più: si riparte dalla scelta vuota.
      categoryId: current?.id ?? '',
    },
  });
  const save = useMutation({
    mutationFn: async ({ categoryId, ...fields }: z.infer<typeof input>) => {
      const body = { ...fields, categoryId: categoryId || null };
      const saved = event
        ? unwrap(
            await api.client.PATCH('/api/v1/organizations/{id}/events/{eventId}', {
              params: { path: { id, eventId: event.id } },
              body,
            }),
          )
        : unwrap(
            await api.client.POST('/api/v1/organizations/{id}/events', {
              params: { path: { id } },
              body,
            }),
          );
      return settleSaleChange(id, event?.saleChange?.version ?? 0, saved);
    },
    onSuccess: async ({ event: saved, change }) => {
      await invalidateEventList(id);
      if (!change || change.state === 'APPLIED') onSaved(saved);
    },
  });
  const started = event?.state === 'IN_CORSO';
  const frozen = !!event?.publication && event.publication.state !== 'FAILED';
  const problem = categoryProblem(event);
  // La categoria già assegnata resta tra le scelte anche se è stata disattivata.
  const choices =
    current && !categories.some((category) => category.id === current.id)
      ? [{ id: current.id, name: `${current.name} (non più disponibile)` }, ...categories]
      : categories;
  return (
    <form onSubmit={form.handleSubmit((data) => save.mutate(data))}>
      <Field
        label="Nome dell’evento"
        readOnly={started || event?.publication?.state === 'PROVISIONING'}
        maxLength={160}
        error={form.formState.errors.title?.message}
        {...form.register('title')}
      />
      <label className="ef-field">
        <span>Descrizione</span>
        <textarea rows={5} maxLength={5000} {...form.register('description')} />
      </label>
      {started ? (
        <p>
          Categoria: <strong>{current?.name}</strong>
        </p>
      ) : (
        <Select label="Categoria dell’evento" {...form.register('categoryId')}>
          <option value="">Da scegliere</option>
          {choices.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </Select>
      )}
      {problem && <p className="notice">{problem}</p>}
      <ErrorMessage error={save.error} />
      {save.data && <SaleChangeNote change={save.data.change} />}
      <Button type="submit" disabled={save.isPending}>
        {save.isPending ? 'Salvataggio…' : frozen ? 'Salva le modifiche' : 'Salva la bozza'}
      </Button>
    </form>
  );
}
