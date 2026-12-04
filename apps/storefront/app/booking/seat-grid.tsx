'use client';
import type { Schemas } from '@eventflow/api-client';
import { seatLabel, seatsInRow, type VenueSector } from '@eventflow/event-contracts';
import { cssColor, type CategoryInfo } from '@eventflow/seat-map';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { formatPrice } from '../format';

type Seat = Schemas['PublicSale']['seats'][number];

/**
 * Griglia dei posti: il palco in alto, una riga per fila, un pulsante per posto. Serve per le
 * sale senza mappa e, nelle sale a settori, per il settore scelto nella mappa generale. Nei
 * settori curvi le file lontane dal palco sono più lunghe: ogni fila è centrata, come in sala.
 * Se le file sono più larghe dello spazio, la griglia si apre al centro e scorre in orizzontale;
 * il numero della fila resta sempre visibile a sinistra.
 */
export function SeatGrid({
  seats,
  selectedIds,
  disabled,
  unavailable,
  onSelect,
  palette,
  sector,
  label,
}: {
  seats: Seat[];
  selectedIds: string[];
  disabled: boolean;
  /** Posti liberi che non si possono più aggiungere (massimo raggiunto). */
  unavailable: string[];
  onSelect: (id: string) => void;
  /** Colori delle categorie, gli stessi della mappa generale. */
  palette: CategoryInfo[];
  /** Settore aperto: dice quante file ci sono e quanti posti ha ognuna. */
  sector?: Pick<VenueSector, 'rows' | 'columns' | 'rowSeats'>;
  label: string;
}) {
  const colors = new Map(palette.map((category) => [category.id, category.color]));
  const columns = sector?.columns ?? Math.max(...seats.map((seat) => seat.number));
  const rows = sector
    ? Array.from({ length: sector.rows }, (_, i) => i + 1)
    : [...new Set(seats.map((seat) => seat.row))];
  const positions = new Map(seats.map((seat) => [`${seat.row}:${seat.number}`, seat]));
  const width = columns * 44 + (columns - 1) * 6;
  const scroller = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  // All'apertura mostra il centro delle file, davanti al palco.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const overflow = element.scrollWidth - element.clientWidth;
    element.scrollLeft = overflow / 2;
    setWide(overflow > 1);
  }, [label, width]);
  return (
    <>
      <p className="seat-legend">
        <span>Libero</span>
        <span>Selezionato</span>
        <span>Occupato</span>
      </p>
      {palette.length > 0 && (
        <ul className="category-legend" aria-label="Categorie e prezzi">
          {palette.map((category) => (
            <li key={category.id}>
              <span aria-hidden="true" style={{ background: cssColor(category.color) }} />
              {category.name} · {formatPrice(category.priceMinor)}
            </li>
          ))}
        </ul>
      )}
      {wide && (
        <p className="muted seat-scroll-hint">
          Le file sono lunghe: scorri la griglia in orizzontale per vedere tutti i posti.
        </p>
      )}
      <div className="seat-map" role="region" aria-label={label} tabIndex={0} ref={scroller}>
        <div className="seat-map-content">
          <div className="stage">PALCO</div>
          {rows.map((row) => (
            <div className="seat-row" key={row} style={{ gridTemplateColumns: `44px ${width}px` }}>
              <span className="row-label">Fila {row}</span>
              <div className="seat-cells">
                {Array.from({ length: sector ? seatsInRow(sector, row) : columns }, (_, i) => {
                  const seat = positions.get(`${row}:${i + 1}`);
                  if (!seat) return <span key={i} aria-hidden="true" />;
                  const pressed = selectedIds.includes(seat.seatId);
                  const price = formatPrice(seat.priceMinor);
                  const color = colors.get(seat.categoryId);
                  return (
                    <button
                      key={i}
                      type="button"
                      className="seat"
                      aria-pressed={pressed}
                      aria-label={`${seatLabel(seat)}, ${seat.categoryName}, ${price}${seat.state !== 'AVAILABLE' ? ', occupato' : ''}`}
                      title={`${seatLabel(seat)} · ${seat.categoryName} · ${price}`}
                      style={
                        color === undefined
                          ? undefined
                          : ({ '--seat-category': cssColor(color) } as CSSProperties)
                      }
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
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
