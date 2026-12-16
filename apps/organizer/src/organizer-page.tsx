import { useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  DEFAULT_PAGE_ACCENT_COLOR,
  DEFAULT_PAGE_PRIMARY_COLOR,
  DEFAULT_TICKET_COLOR,
  MAX_PAGE_DESCRIPTION_LENGTH,
  MAX_TICKET_TEXT_LENGTH,
  MAX_COVER_SIZE_MIB,
  readableTextColor,
} from '@eventflow/event-contracts';
import { Alert, Button, Field, Loading, TicketBrand } from '@eventflow/ui';
import { api, queryClient, unwrap } from './api';
import { ErrorMessage } from './feedback';

const imageUrl = (id: string) => `/api/v1/organizer-images/${id}`;
type ImageKind = 'logo' | 'header' | 'ticket-logo';

/** Sceglie un'immagine e la carica subito: i controlli sono quelli delle locandine. */
function ImagePicker({
  organizerId,
  kind,
  label,
  value,
  onChange,
}: {
  organizerId: string;
  kind: ImageKind;
  label: string;
  value: string | null;
  onChange: (imageId: string | null) => void;
}) {
  const [error, setError] = useState('');
  const upload = useMutation({
    mutationFn: async (file: File) =>
      unwrap(
        await api.client.POST('/api/v1/organizations/{id}/images/{kind}', {
          params: { path: { id: organizerId, kind } },
          body: { file },
          bodySerializer(body) {
            const data = new FormData();
            data.set('file', body.file, kind);
            return data;
          },
        }),
      ),
    onSuccess: (result) => onChange(result.imageId),
  });
  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    setError('');
    if (!file) return;
    if (file.size > MAX_COVER_SIZE_MIB * 1024 * 1024) {
      setError(`L’immagine può pesare al massimo ${MAX_COVER_SIZE_MIB} MiB.`);
      return;
    }
    upload.mutate(file);
  }
  return (
    <div className="image-picker">
      {value && <img src={imageUrl(value)} alt={`${label}: anteprima`} />}
      <Field
        label={label}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={upload.isPending}
        onChange={choose}
      />
      {upload.isPending && <p role="status">Controllo dell’immagine…</p>}
      {error && <Alert>{error}</Alert>}
      <ErrorMessage error={upload.error} />
      {value && (
        <Button variant="secondary" type="button" onClick={() => onChange(null)}>
          Togli l’immagine
        </Button>
      )}
    </div>
  );
}

function Notes({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: string;
  max: number;
  onChange: (value: string) => void;
}) {
  return (
    <div className="ef-field">
      <label>
        {label}
        <textarea
          rows={5}
          maxLength={max}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    </div>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label} type="color" value={value} onChange={(e) => onChange(e.target.value)} />
  );
}

const emptyToNull = (value: string) => (value.trim() === '' ? null : value.trim());

/** UC-EVT-06, flusso principale: la pagina pubblica, con l'anteprima che si aggiorna a ogni modifica. */
function PageSettings({ id }: { id: string }) {
  const page = usePageData(id);
  if (page.isPending) return <Loading />;
  if (!page.data) return <ErrorMessage error={page.error} />;
  return <PageForm id={id} saved={page.data} key={page.data.updatedAt ?? 'new'} />;
}

function usePageData(id: string) {
  return useQuery({
    queryKey: ['organizer-page', id],
    queryFn: async () =>
      unwrap(await api.client.GET('/api/v1/organizations/{id}/page', { params: { path: { id } } })),
  });
}
type Page = NonNullable<ReturnType<typeof usePageData>['data']>;

function PageForm({ id, saved }: { id: string; saved: Page }) {
  const [displayName, setDisplayName] = useState(saved.displayName ?? '');
  const [description, setDescription] = useState(saved.description ?? '');
  const [primaryColor, setPrimaryColor] = useState(saved.primaryColor);
  const [accentColor, setAccentColor] = useState(saved.accentColor);
  const [contactEmail, setContactEmail] = useState(saved.contactEmail ?? '');
  const [contactPhone, setContactPhone] = useState(saved.contactPhone ?? '');
  const [website, setWebsite] = useState(saved.website ?? '');
  const [logoId, setLogoId] = useState(saved.logoId);
  const [headerId, setHeaderId] = useState(saved.headerId);
  const [done, setDone] = useState(false);
  const save = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.client.PUT('/api/v1/organizations/{id}/page', {
          params: { path: { id } },
          body: {
            displayName: emptyToNull(displayName),
            description: emptyToNull(description),
            primaryColor,
            accentColor,
            contactEmail: emptyToNull(contactEmail),
            contactPhone: emptyToNull(contactPhone),
            website: emptyToNull(website),
            logoId,
            headerId,
          },
        }),
      ),
    onSuccess: async () => {
      setDone(true);
      await queryClient.invalidateQueries({ queryKey: ['organizer-page', id] });
    },
  });
  const name = emptyToNull(displayName) ?? saved.organizerName;
  function submit(event: FormEvent) {
    event.preventDefault();
    setDone(false);
    save.mutate();
  }
  return (
    <div className="branding-layout">
      <form onSubmit={submit} onChange={() => setDone(false)}>
        <Field
          label="Nome visualizzato"
          value={displayName}
          maxLength={100}
          placeholder={saved.organizerName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
        <Notes
          label="Descrizione"
          value={description}
          max={MAX_PAGE_DESCRIPTION_LENGTH}
          onChange={setDescription}
        />
        <ColorField label="Colore principale" value={primaryColor} onChange={setPrimaryColor} />
        <ColorField label="Colore di risalto" value={accentColor} onChange={setAccentColor} />
        <ImagePicker
          organizerId={id}
          kind="logo"
          label="Logo"
          value={logoId}
          onChange={setLogoId}
        />
        <ImagePicker
          organizerId={id}
          kind="header"
          label="Immagine di testata"
          value={headerId}
          onChange={setHeaderId}
        />
        <Field
          label="Email pubblica"
          type="email"
          value={contactEmail}
          maxLength={200}
          onChange={(e) => setContactEmail(e.target.value)}
        />
        <Field
          label="Telefono pubblico"
          type="tel"
          value={contactPhone}
          maxLength={30}
          onChange={(e) => setContactPhone(e.target.value)}
        />
        <Field
          label="Sito web (https://…)"
          type="url"
          value={website}
          maxLength={200}
          onChange={(e) => setWebsite(e.target.value)}
        />
        <ErrorMessage error={save.error} />
        {done && <p role="status">Pagina salvata.</p>}
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Salvo…' : 'Salva la pagina'}
        </Button>
      </form>
      <aside aria-label="Anteprima della pagina pubblica">
        <h4>Anteprima</h4>
        <div className="page-preview" style={{ borderColor: primaryColor }}>
          {headerId && <img className="page-preview-header" src={imageUrl(headerId)} alt="" />}
          <div
            className="page-preview-title"
            style={{ background: primaryColor, color: readableTextColor(primaryColor) }}
          >
            {logoId && <img src={imageUrl(logoId)} alt={`Logo di ${name}`} />}
            <h5>{name}</h5>
          </div>
          {description.trim() && <p className="page-preview-text">{description}</p>}
          <p>
            <span
              className="page-preview-accent"
              style={{ background: accentColor, color: readableTextColor(accentColor) }}
            >
              Eventi in programma
            </span>
          </p>
          {(contactEmail || contactPhone || website) && (
            <ul className="page-preview-contacts">
              {contactEmail && <li>{contactEmail}</li>}
              {contactPhone && <li>{contactPhone}</li>}
              {website && <li>{website}</li>}
            </ul>
          )}
        </div>
        <p className="muted">
          La pagina mostra anche i tuoi eventi Pubblicati e In corso. Salvata, la trovi dal
          dettaglio di un tuo evento nel sito.
        </p>
      </aside>
    </div>
  );
}

/** UC-EVT-06, flusso 1a: logo, colore e testo aggiuntivo dei biglietti. */
function TemplateSettings({ id, organizerName }: { id: string; organizerName: string }) {
  const template = useQuery({
    queryKey: ['ticket-template', id],
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/organizations/{id}/ticket-template', {
          params: { path: { id } },
        }),
      ),
  });
  if (template.isPending) return <Loading />;
  if (!template.data) return <ErrorMessage error={template.error} />;
  return (
    <TemplateForm
      id={id}
      organizerName={organizerName}
      saved={template.data}
      key={template.data.updatedAt ?? 'new'}
    />
  );
}

function TemplateForm({
  id,
  organizerName,
  saved,
}: {
  id: string;
  organizerName: string;
  saved: { logoId: string | null; color: string; text: string | null };
}) {
  const [logoId, setLogoId] = useState(saved.logoId);
  const [color, setColor] = useState(saved.color);
  const [text, setText] = useState(saved.text ?? '');
  const [done, setDone] = useState(false);
  const save = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.client.PUT('/api/v1/organizations/{id}/ticket-template', {
          params: { path: { id } },
          body: { logoId, color, text: emptyToNull(text) },
        }),
      ),
    onSuccess: async () => {
      setDone(true);
      await queryClient.invalidateQueries({ queryKey: ['ticket-template', id] });
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    setDone(false);
    save.mutate();
  }
  return (
    <div className="branding-layout">
      <form onSubmit={submit} onChange={() => setDone(false)}>
        <ImagePicker
          organizerId={id}
          kind="ticket-logo"
          label="Logo del biglietto"
          value={logoId}
          onChange={setLogoId}
        />
        <ColorField label="Colore della fascia" value={color} onChange={setColor} />
        <Field
          label="Testo aggiuntivo"
          value={text}
          maxLength={MAX_TICKET_TEXT_LENGTH}
          onChange={(e) => setText(e.target.value)}
        />
        <ErrorMessage error={save.error} />
        {done && <p role="status">Modello salvato: vale per le prossime stampe dei biglietti.</p>}
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Salvo…' : 'Salva il modello'}
        </Button>
      </form>
      <aside aria-label="Anteprima del biglietto">
        <h4>Anteprima di un biglietto di esempio</h4>
        <div className="ticket-preview">
          <TicketBrand
            name={organizerName}
            logoSrc={logoId ? imageUrl(logoId) : null}
            color={color}
            textColor={readableTextColor(color)}
            text={emptyToNull(text)}
          />
          <div className="ticket-preview-body">
            <strong>Concerto di esempio</strong>
            <p>Sabato 20 giugno, 21:00 · Teatro Verdi, Salerno</p>
            <p>Categoria: Platea · Posto: Fila B, 12</p>
            <div className="ticket-preview-qr" aria-hidden="true">
              QR
            </div>
            <code>CODICE-DEL-BIGLIETTO</code>
          </div>
        </div>
        <p className="muted">
          Il QR, il codice, l’evento, la data, il luogo, la categoria e il posto restano sempre
          leggibili: il modello cambia solo la fascia in alto.
        </p>
      </aside>
    </div>
  );
}

const views = [
  { key: 'page', label: 'Pagina pubblica' },
  { key: 'tickets', label: 'Modello dei biglietti' },
] as const;

/** UC-EVT-06: personalizzare la pagina pubblica e i biglietti. */
export function OrganizerPage({ id }: { id: string }) {
  const [view, setView] = useState<(typeof views)[number]['key']>('page');
  const page = usePageData(id);
  let body: ReactNode;
  if (view === 'page') body = <PageSettings id={id} />;
  else if (page.data)
    body = (
      <TemplateSettings id={id} organizerName={page.data.displayName ?? page.data.organizerName} />
    );
  else body = page.isPending ? <Loading /> : <ErrorMessage error={page.error} />;
  return (
    <>
      <div className="section-heading">
        <div>
          <h3>Pagina pubblica e biglietti</h3>
          <p className="muted">
            Colori, logo e testi che i clienti vedono sulla tua pagina e sui biglietti stampati.
            Valori di partenza: {DEFAULT_PAGE_PRIMARY_COLOR}, {DEFAULT_PAGE_ACCENT_COLOR} e{' '}
            {DEFAULT_TICKET_COLOR}.
          </p>
        </div>
      </div>
      <nav className="section-tabs" aria-label="Cosa personalizzare">
        {views.map(({ key, label }) => (
          <Button
            key={key}
            variant={view === key ? 'primary' : 'secondary'}
            onClick={() => setView(key)}
          >
            {label}
          </Button>
        ))}
      </nav>
      {body}
    </>
  );
}
