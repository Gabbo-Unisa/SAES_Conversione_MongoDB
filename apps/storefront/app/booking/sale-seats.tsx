'use client';
import type { Schemas } from '@eventflow/api-client';
import { MAX_SEATS_PER_ORDER } from '@eventflow/event-contracts';
import { VenueMapView } from '@eventflow/seat-map';
import { formatPrice } from '../format';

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
