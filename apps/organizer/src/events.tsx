import { lazy, Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Dialog, EmptyState, Loading } from '@eventflow/ui';
import type { Schemas } from './api';
import { ErrorMessage } from './feedback';
import { EventCover } from './event-cover';
import { categoryProblem, EventForm } from './event-form';
import { eventListOptions } from './event-queries';
import { EventPublication, type EventSection } from './event-publication';
import { placeText } from './event-summary';
import { ChangeAlertNote, SaleChangeNote } from './sale-change';
import { formatInZone } from './zone-time';
const EventConfiguration = lazy(() =>
  import('./event-configuration').then((module) => ({ default: module.EventConfiguration })),
);
const EventStaff = lazy(() =>
  import('./event-staff').then(({ EventStaff }) => ({ default: EventStaff })),
);

type OrganizerEvent = Schemas['OrganizerEvent'];
/** La finestra aperta: una parte di un evento, un evento nuovo o la proposta dopo la creazione. */
type Open = { section: EventSection | 'created'; event: OrganizerEvent } | { section: 'new' };

/** Gli eventi dell'organizzatore, gestiti dal suo account (UC-EVT-01, 02, 03 e 04). */
export function Events({
  id,
  onOpenTeam,
  onOpenSales,
}: {
  id: string;
  onOpenTeam: () => void;
  onOpenSales: (eventId: string) => void;
}) {
  const events = useQuery(eventListOptions(id));
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const onOpenChange = (value: boolean) => {
    if (!value) close();
  };
  /** L'evento della finestra, se è aperta proprio quella parte. */
  const eventIn = (section: EventSection | 'created') =>
    open && open.section !== 'new' && open.section === section ? open.event : null;
  const details = eventIn('details'),
    created = eventIn('created'),
    staff = eventIn('staff'),
    cover = eventIn('cover'),
    sales = eventIn('sales');
  const published = !!details?.publication && details.publication.state !== 'FAILED';
  return (
    <>
      <div className="section-heading">
        <div>
          <h3>Eventi</h3>
          <p className="muted">Salva l’idea del tuo prossimo evento e completala quando vuoi.</p>
        </div>
        <Button onClick={() => setOpen({ section: 'new' })}>Nuovo evento</Button>
      </div>
      <ErrorMessage error={events.error} />
      {events.isPending && <Loading />}
      {events.data?.events.length === 0 && (
        <EmptyState title="Ancora nessun evento">
          Crea la prima bozza: aggiungi nome, descrizione e categoria.
        </EmptyState>
      )}
      <div className="event-grid">
        {events.data?.events.map((event) => (
          <EventCard
            key={event.id}
            id={id}
            event={event}
            onOpen={(section) => setOpen({ section, event })}
            onOpenSales={() => onOpenSales(event.id)}
          />
        ))}
      </div>
      <Dialog
        open={open?.section === 'new' || details !== null}
        onOpenChange={onOpenChange}
        title={details ? 'Modifica l’evento' : 'Nuovo evento'}
        description={
          details?.state === 'IN_CORSO'
            ? 'L’evento è in corso: puoi cambiare solo la descrizione e la locandina.'
            : published
              ? 'Le modifiche si vedono subito nella pagina pubblica.'
              : 'La bozza è visibile solo a te. Puoi salvarla anche incompleta.'
        }
      >
        <EventForm
          key={details?.id ?? 'new'}
          id={id}
          event={details}
          onSaved={(event) => (details ? close() : setOpen({ section: 'created', event }))}
        />
      </Dialog>
      <Dialog
        open={created !== null}
        onOpenChange={onOpenChange}
        title="Bozza salvata"
        description="Il prossimo passo sono luogo, date e categorie di biglietto."
      >
        <p>Vuoi configurare adesso la vendita dei biglietti? Potrai farlo anche più tardi.</p>
        <div className="dialog-actions">
          <Button onClick={() => created && setOpen({ section: 'sales', event: created })}>
            Configura la vendita
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={staff !== null}
        onOpenChange={onOpenChange}
        title="Staff dell’evento"
        description={staff ? staff.title : 'Addetti assegnati'}
      >
        {staff && (
          <Suspense fallback={<Loading />}>
            <EventStaff
              key={staff.id}
              organizerId={id}
              eventId={staff.id}
              onOpenTeam={() => {
                close();
                onOpenTeam();
              }}
            />
          </Suspense>
        )}
      </Dialog>
      <Dialog
        open={cover !== null}
        onOpenChange={onOpenChange}
        title="Locandina dell’evento"
        description="Immagine statica JPEG, PNG o WebP, fino a 5 MiB e 16 megapixel."
      >
        {cover && <EventCover id={id} event={cover} onSaved={close} />}
      </Dialog>
      <Dialog
        wide
        open={sales !== null}
        onOpenChange={onOpenChange}
        title="Impostazioni di vendita"
        description={
          sales?.publication?.state === 'PUBLISHED'
            ? 'L’evento è in vendita: i posti già riservati o venduti non si toccano.'
            : 'Compila luogo, date, prezzi e mappa dei posti. Le impostazioni restano nella bozza.'
        }
      >
        {sales && (
          <Suspense fallback={<Loading />}>
            <EventConfiguration key={sales.id} id={id} eventId={sales.id} onSaved={close} />
          </Suspense>
        )}
      </Dialog>
    </>
  );
}

function EventCard({
  id,
  event,
  onOpen,
  onOpenSales,
}: {
  id: string;
  event: OrganizerEvent;
  onOpen: (section: EventSection) => void;
  onOpenSales: () => void;
}) {
  const { configuration } = event;
  const problem = categoryProblem(event);
  return (
    <article className="event-card">
      {event.coverId && (
        <img
          className="cover-preview"
          loading="lazy"
          src={`/api/v1/organizations/${id}/events/${event.id}/cover?v=${event.coverId}`}
          alt={`Locandina: ${event.title}`}
        />
      )}
      <EventPublication id={id} event={event} onFix={onOpen} />
      {event.state !== 'CONCLUSO' && <SaleChangeNote change={event.saleChange} />}
      {event.state !== 'CONCLUSO' && <ChangeAlertNote alert={event.changeAlert} />}
      <h3>{event.title}</h3>
      {event.category && <p>{event.category.name}</p>}
      {problem && <p className="notice">{problem}</p>}
      {configuration && (
        <p>
          {formatInZone(configuration.startsAt, configuration.timeZone)}
          <br />
          {placeText(configuration)}
        </p>
      )}
      <p>{event.description || 'Descrizione non ancora aggiunta.'}</p>
      {event.state === 'CONCLUSO' && (
        // UC-EVT-02, flusso 2a.
        <p className="muted">L’evento è concluso: i suoi dati si possono solo consultare.</p>
      )}
      <Button variant="secondary" onClick={() => onOpen('staff')}>
        Staff dell’evento
      </Button>
      {event.publication?.state === 'PUBLISHED' && (
        <Button variant="secondary" onClick={onOpenSales}>
          Dati di vendita
        </Button>
      )}
      {event.state !== 'CONCLUSO' && (
        <>
          <Button variant="secondary" onClick={() => onOpen('cover')}>
            Locandina
          </Button>
          {event.publication?.state !== 'PROVISIONING' && (
            <Button
              variant="secondary"
              disabled={event.saleChange?.state === 'PENDING'}
              onClick={() => onOpen('sales')}
            >
              {event.publication?.state === 'PUBLISHED'
                ? 'Date, luogo e biglietti'
                : 'Configura la vendita'}
            </Button>
          )}
          <Button variant="secondary" onClick={() => onOpen('details')}>
            Modifica
          </Button>
        </>
      )}
    </article>
  );
}
