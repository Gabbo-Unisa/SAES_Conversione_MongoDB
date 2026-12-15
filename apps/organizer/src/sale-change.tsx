import { seatLabel } from '@eventflow/event-contracts';
import { api, unwrap, type Schemas } from './api';

type Detail = Schemas['OrganizerEventDetail'];
type SaleChange = Schemas['SaleChange'];
const CHECK_EVERY_MS = 1_000;
const WAIT_AT_MOST_MS = 30_000;

/**
 * Modificare un evento in vendita richiede il controllo dei posti (Reservation), che arriva poco
 * dopo. Qui si aspetta l'esito. `change` è null se il salvataggio non ne aveva bisogno; resta
 * PENDING se l'esito tarda: la modifica prosegue comunque da sola.
 */
export async function settleSaleChange(
  organizationId: string,
  previousVersion: number,
  saved: Detail,
): Promise<{ event: Detail; change: SaleChange | null }> {
  let event = saved;
  if ((event.saleChange?.version ?? 0) <= previousVersion) return { event, change: null };
  const deadline = Date.now() + WAIT_AT_MOST_MS;
  while (event.saleChange?.state === 'PENDING' && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, CHECK_EVERY_MS));
    try {
      event = unwrap(
        await api.client.GET('/api/v1/organizations/{id}/events/{eventId}', {
          params: { path: { id: organizationId, eventId: event.id } },
        }),
      );
    } catch {
      // Il salvataggio è già riuscito: un guasto mentre si aspetta non lo annulla.
    }
  }
  return { event, change: event.saleChange };
}

const seatStates = { RISERVATO: 'riservato', VENDUTO: 'venduto' } as const;

/** L'esito dell'ultima modifica, se non è andata a buon fine o è ancora in corso (UC-EVT-02, 6a). */
export function SaleChangeNote({ change }: { change: SaleChange | null }) {
  if (change?.state === 'PENDING')
    return (
      <p className="notice" role="status">
        La modifica è in corso: sto controllando i posti già riservati o venduti. Finché non finisce
        restano validi i dati di prima.
      </p>
    );
  if (change?.state !== 'REFUSED' || !change.refusal) return null;
  const { code, seats, seatCount, categories, quantities = [] } = change.refusal;
  return (
    <div className="notice" role="alert">
      <p>
        <strong>L’ultima modifica non è stata applicata</strong>: valgono ancora i dati di prima.
      </p>
      {code === 'INVALID_SNAPSHOT' && <p>I dati della vendita non sono coerenti: controllali.</p>}
      {code === 'EVENT_STARTED' && (
        <p>
          Quando la modifica è stata elaborata l’evento era già iniziato, oppure la nuova data era
          già passata.
        </p>
      )}
      {quantities.length > 0 && (
        <>
          <p>Queste categorie non possono scendere sotto i biglietti già venduti e riservati:</p>
          <ul className="refused-seats">
            {quantities.map((item) => (
              <li key={item.categoryName}>
                {item.categoryName} · venduti {item.sold} · riservati {item.reserved} · quantità
                richiesta {item.requested}
              </li>
            ))}
          </ul>
        </>
      )}
      {categories.length > 0 && (
        <p>
          Queste categorie hanno biglietti riservati o venduti e non si possono eliminare:{' '}
          {categories.join(', ')}. Al loro posto puoi chiuderne le vendite.
        </p>
      )}
      {seatCount > 0 && (
        <>
          <p>Questi posti devono mantenere settore, fila, numero e categoria:</p>
          <ul className="refused-seats">
            {seats.map((seat) => (
              <li key={seat.seatId}>
                {seatLabel(seat)} · {seat.categoryName} · {seatStates[seat.state]}
              </li>
            ))}
            {seatCount > seats.length && <li>e altri {seatCount - seats.length}</li>}
          </ul>
        </>
      )}
    </div>
  );
}

const customers = (count: number) => (count === 1 ? '1 cliente' : `${count} clienti`);

/** Gli avvisi ai clienti dopo un cambio di data, ora o luogo (UC-EVT-02, flussi 3a e 8a). */
export function ChangeAlertNote({ alert }: { alert: Schemas['ChangeAlert'] | null }) {
  if (!alert) return null;
  const { outcome, recipients, sent } = alert;
  if (outcome === null)
    return (
      <p className="muted" role="status">
        Data, ora o luogo cambiati: l’avviso ai clienti è in invio.
      </p>
    );
  if (outcome === 'INVIATO')
    return (
      <p className="muted">
        {recipients === 0
          ? 'Data, ora o luogo cambiati: non c’era nessun cliente da avvisare.'
          : `Data, ora o luogo cambiati: avviso inviato a ${customers(recipients)}.`}
      </p>
    );
  return (
    <p className="notice" role="alert">
      <strong>
        {outcome === 'FALLITO'
          ? 'Non è stato possibile avvisare i clienti.'
          : `L’avviso è partito solo per ${customers(sent)} su ${recipients}.`}
      </strong>{' '}
      La modifica resta salvata e i dati nuovi si vedono nel catalogo.
    </p>
  );
}
