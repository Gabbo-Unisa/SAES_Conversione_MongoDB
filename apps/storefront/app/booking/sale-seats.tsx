'use client';
import { useMemo, useState } from 'react';
import type { Schemas } from '@eventflow/api-client';
import {
  MAX_SEATS_PER_ORDER,
  seatLabel,
  seatSector,
  type VenueMap,
} from '@eventflow/event-contracts';
import { VenueMapView } from '@eventflow/seat-map';
import { formatPrice } from '../format';

type SeatProps = {
  sale: Schemas['PublicSale'];
  selectedIds: string[];
  disabled: boolean;
  onSelect: (id: string) => void;
};

/**
 * Sala con i settori: prima la mappa generale, dove si sceglie il settore; poi la mappa del
 * settore, dove si scelgono i posti. I posti scelti restano anche cambiando settore.
 */
function SectorSeats({
  sale,
  map,
  selectedIds,
  disabled,
  onSelect,
}: SeatProps & { map: VenueMap }) {
  const [focus, setFocus] = useState<string | null>(null);
  const sector = map.sectors?.find((item) => item.id === focus);
  const sectorSeats = useMemo(
    () => (focus ? sale.seats.filter((seat) => seatSector(seat.seatId) === focus) : []),
    [sale.seats, focus],
  );
  // Raggiunto il massimo, gli altri posti del settore non si possono più scegliere.
  const unavailable =
    selectedIds.length >= MAX_SEATS_PER_ORDER
      ? sectorSeats.filter((s) => !selectedIds.includes(s.seatId)).map((s) => s.seatId)
      : [];
  const chosen = sale.seats.filter((seat) => selectedIds.includes(seat.seatId));
  return (
    <div className="buyer-venue-map">
      <div className="sector-header">
        {sector ? (
          <>
            <button type="button" onClick={() => setFocus(null)}>
              ← Tutti i settori
            </button>
            <strong>Settore {sector.label}</strong>
          </>
        ) : (
          <p className="muted">Scegli un settore della sala per vedere i suoi posti.</p>
        )}
      </div>
      <VenueMapView
        map={map}
        seats={sale.seats}
        selectedIds={selectedIds}
        disabled={disabled}
        disabledIds={unavailable}
        onSelect={onSelect}
        currency={sale.currency}
        {...(sector ? { focus: sector.id } : { overview: true, onSectorSelect: setFocus })}
      />
      {chosen.length > 0 && (
        <ul className="chosen-seats" aria-label="Posti scelti">
          {chosen.map((seat) => (
            <li key={seat.seatId}>
              {seatLabel(seat)} · {seat.categoryName} · {formatPrice(seat.priceMinor)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SaleSeats({
  sale,
  selectedIds,
  disabled,
  onSelect,
}: {
  sale: Schemas['PublicSale'];
  selectedIds: string[];
  disabled: boolean;
  onSelect: (id: string) => void;
}) {
  if (sale.seatMap?.sectors?.length)
    return (
      <SectorSeats
        sale={sale}
        map={sale.seatMap}
        selectedIds={selectedIds}
        disabled={disabled}
        onSelect={onSelect}
      />
    );
  const unavailable =
    selectedIds.length >= MAX_SEATS_PER_ORDER
      ? sale.seats.filter((s) => !selectedIds.includes(s.seatId)).map((s) => s.seatId)
      : [];
  if (sale.seatMap)
    return (
      <div className="buyer-venue-map">
        <VenueMapView
          map={sale.seatMap}
          seats={sale.seats}
          selectedIds={selectedIds}
          disabled={disabled}
          disabledIds={unavailable}
          onSelect={onSelect}
          currency={sale.currency}
        />
      </div>
    );
  const columns = Math.max(...sale.seats.map((seat) => seat.number));
  const rows = [...new Set(sale.seats.map((seat) => seat.row))];
  const positions = new Map(sale.seats.map((seat) => [`${seat.row}:${seat.number}`, seat]));
  return (
    <>
      <p className="seat-legend">
        <span>Libero</span>
        <span>Selezionato</span>
        <span>Occupato</span>
      </p>
      <div
        className="seat-map"
        role="region"
        aria-label="Mappa dei posti, scorrimento orizzontale"
        tabIndex={0}
      >
        <div className="stage">PALCO</div>
        {rows.map((row) => (
          <div
            className="seat-row"
            key={row}
            style={{ gridTemplateColumns: `44px repeat(${columns}, 44px)` }}
          >
            <span className="row-label">Fila {row}</span>
            {Array.from({ length: columns }, (_, i) => {
              const seat = positions.get(`${row}:${i + 1}`);
              if (!seat) return <span key={i} aria-hidden="true" />;
              const pressed = selectedIds.includes(seat.seatId);
              return (
                <button
                  key={i}
                  type="button"
                  className="seat"
                  aria-pressed={pressed}
                  aria-label={`Fila ${row}, posto ${seat.number}, ${seat.categoryName}, ${formatPrice(seat.priceMinor)}${seat.state !== 'AVAILABLE' ? ', occupato' : ''}`}
                  disabled={
                    disabled || seat.state !== 'AVAILABLE' || unavailable.includes(seat.seatId)
                  }
                  onClick={() => onSelect(seat.seatId)}
                >
                  {seat.number}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}
