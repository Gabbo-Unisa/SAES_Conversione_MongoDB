'use client';
import { useMemo, useState } from 'react';
import type { Schemas } from '@eventflow/api-client';
import { seatLabel, seatSector, sectorTitle, type VenueMap } from '@eventflow/event-contracts';
import { categoryPalette, VenueMapView } from '@eventflow/seat-map';
import { formatPrice } from '../format';
import { SeatGrid } from './seat-grid';

type SeatProps = {
  sale: Schemas['PublicSale'];
  selectedIds: string[];
  disabled: boolean;
  onSelect: (id: string) => void;
};

/**
 * Posti liberi che adesso non si possono scegliere: la loro categoria non è in vendita, oppure il
 * cliente ha già raggiunto il massimo.
 */
function unavailableSeats(sale: Schemas['PublicSale'], selectedIds: string[]) {
  const onSale = new Set(
    sale.categories.filter(({ state }) => state === 'OPEN').map(({ id }) => id),
  );
  const full = selectedIds.length >= sale.maxTickets;
  return sale.seats
    .filter(
      ({ seatId, categoryId }) =>
        !onSale.has(categoryId) || (full && !selectedIds.includes(seatId)),
    )
    .map(({ seatId }) => seatId);
}

/**
 * Sala con i settori: prima la mappa generale, dove si sceglie il settore (la sua forma si
 * illumina al passaggio del mouse); poi la griglia dei posti di quel settore. I posti scelti
 * restano anche cambiando settore.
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
  const palette = useMemo(() => categoryPalette(sale.seats), [sale.seats]);
  const sectorSeats = useMemo(
    () => (focus ? sale.seats.filter((seat) => seatSector(seat.seatId) === focus) : []),
    [sale.seats, focus],
  );
  const unavailable = unavailableSeats({ ...sale, seats: sectorSeats }, selectedIds);
  const chosen = sale.seats.filter((seat) => selectedIds.includes(seat.seatId));
  const free = sectorSeats.filter((seat) => seat.state === 'LIBERO').length;
  return (
    <div className="sector-seats">
      {sector ? (
        <>
          <div className="sector-header">
            <button type="button" onClick={() => setFocus(null)}>
              ← Tutti i settori
            </button>
            <strong>{sectorTitle(sector.label)}</strong>
            <span className="muted">
              {free ? `${free} posti liberi su ${sectorSeats.length}` : 'Settore esaurito'}
            </span>
          </div>
          <SeatGrid
            seats={sectorSeats}
            sector={sector}
            palette={palette}
            selectedIds={selectedIds}
            disabled={disabled}
            unavailable={unavailable}
            onSelect={onSelect}
            label={`Posti del ${sectorTitle(sector.label)}, scorrimento orizzontale`}
          />
        </>
      ) : (
        <div className="buyer-venue-map">
          <p className="muted sector-hint">
            <strong>1. Scegli il settore</strong> · 2. Scegli i posti
          </p>
          <VenueMapView
            map={map}
            seats={sale.seats}
            selectedIds={selectedIds}
            disabled={disabled}
            onSelect={onSelect}
            currency={sale.currency}
            overview
            onSectorSelect={setFocus}
          />
        </div>
      )}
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

export function SaleSeats({ sale, selectedIds, disabled, onSelect }: SeatProps) {
  const palette = useMemo(() => categoryPalette(sale.seats), [sale.seats]);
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
  const unavailable = unavailableSeats(sale, selectedIds);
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
  return (
    <SeatGrid
      seats={sale.seats}
      palette={palette}
      selectedIds={selectedIds}
      disabled={disabled}
      unavailable={unavailable}
      onSelect={onSelect}
      label="Mappa dei posti, scorrimento orizzontale"
    />
  );
}
