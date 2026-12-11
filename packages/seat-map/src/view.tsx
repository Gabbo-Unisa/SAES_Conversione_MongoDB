'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { seatSector } from '@eventflow/event-contracts';
import { attachAsync } from './lifecycle.js';
import {
  canSelect,
  categoryPalette,
  cssColor,
  describeSeat,
  describeSector,
  HELD_COLOR,
  sectorSummaries,
  SOLD_COLOR,
  SOLD_OUT_COLOR,
} from './presentation.js';
import type { MapRenderer } from './renderer.js';
import type { VenueMapViewProps } from './types.js';

const PAGE_SIZE = 50;
const toolbarStyle = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' as const };

/** Campione di colore della legenda: un pallino per i posti, un riquadro per i settori. */
function Swatch({
  color,
  area = false,
  ring = false,
}: {
  color: number;
  area?: boolean;
  ring?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-block',
        boxSizing: 'border-box',
        width: 12,
        height: 12,
        marginRight: 5,
        verticalAlign: '-1px',
        borderRadius: area ? 3 : '50%',
        background: area || ring ? 'transparent' : cssColor(color),
        border: area || ring ? `2px solid ${cssColor(color)}` : undefined,
      }}
    />
  );
}

export function VenueMapView(props: VenueMapViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const renderer = useRef<MapRenderer | undefined>(undefined);
  const latest = useRef(props);
  latest.current = props;
  const [fallback, setFallback] = useState(false);
  const [ready, setReady] = useState(false);
  const [showList, setShowList] = useState(false);
  const [tooltip, setTooltip] = useState('');
  const [page, setPage] = useState(0);
  useEffect(() => {
    const element = host.current;
    if (!element || fallback) return;
    const detach = attachAsync(
      async (signal) => {
        const module = await import('./renderer.js');
        if (signal.aborted) throw new Error('Unmounted');
        return module.createRenderer(
          element,
          latest.current,
          setTooltip,
          () => setFallback(true),
          signal,
        );
      },
      (value) => {
        renderer.current = value;
        value.update(latest.current);
        setReady(true);
      },
      () => {
        renderer.current = undefined;
        setFallback(true);
      },
    );
    return () => {
      detach();
      renderer.current = undefined;
    };
  }, [fallback]);
  useEffect(() => {
    renderer.current?.update(props);
  }, [
    props.map,
    props.seats,
    props.selectedIds,
    props.disabledIds,
    props.disabled,
    props.edit,
    props.tool,
    props.onSelect,
    props.onMove,
    props.onBoxSelect,
    props.currency,
    props.focus,
    props.overview,
    props.onSectorSelect,
  ]);
  const seats = useMemo(() => {
    const ids = new Set(props.map.seats.map((seat) => seat.seatId));
    return props.seats.filter(
      (seat) => ids.has(seat.seatId) && (!props.focus || seatSector(seat.seatId) === props.focus),
    );
  }, [props.map, props.seats, props.focus]);
  const { overview, map, seats: allSeats, edit } = props;
  const sectors = useMemo(
    () => (overview ? sectorSummaries({ map, seats: allSeats, edit }) : []),
    [overview, map, allSeats, edit],
  );
  useEffect(() => setPage(0), [props.focus, props.overview]);
  // Stessi colori della piantina: la palette nasce da tutti i posti della sala.
  const palette = useMemo(() => categoryPalette(allSeats), [allSeats]);
  const shown = new Set(seats.map((seat) => seat.categoryId));
  const categories = palette.filter((category) => shown.has(category.id));
  const pageCount = Math.max(1, Math.ceil(seats.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const listVisible = fallback || showList;
  return (
    <section
      aria-label={props.edit ? 'Editor della piantina della sala' : 'Scelta dei posti nella sala'}
      style={{ minWidth: 0, width: '100%' }}
    >
      <div className="venue-map-controls" style={toolbarStyle}>
        <button
          type="button"
          aria-label="Ingrandisci la piantina"
          disabled={fallback || !ready || showList}
          onClick={() => renderer.current?.zoom(1.25)}
        >
          +
        </button>
        <button
          type="button"
          aria-label="Riduci la piantina"
          disabled={fallback || !ready || showList}
          onClick={() => renderer.current?.zoom(0.8)}
        >
          −
        </button>
        <button
          type="button"
          disabled={fallback || !ready || showList}
          onClick={() => renderer.current?.fit()}
        >
          {props.focus ? 'Mostra tutto il settore' : 'Mostra tutta la sala'}
        </button>
        <button
          type="button"
          aria-pressed={listVisible}
          disabled={fallback}
          onClick={() => setShowList((value) => !value)}
        >
          {listVisible
            ? 'Piantina della sala'
            : props.overview
              ? 'Elenco dei settori'
              : 'Elenco dei posti'}
        </button>
      </div>
      {fallback && (
        <p role="status">
          Piantina grafica non disponibile. Scegli {props.overview ? 'il settore' : 'i posti'}{' '}
          dall’elenco.
        </p>
      )}
      {!fallback && !ready && <p role="status">Caricamento della piantina…</p>}
      <div
        ref={host}
        className="venue-map-canvas"
        aria-label="Piantina della sala. Per scegliere da tastiera apri l’elenco dei posti."
        style={{
          height: 'var(--venue-map-height, clamp(280px, 55vh, 580px))',
          width: '100%',
          display: listVisible ? 'none' : 'block',
          touchAction: 'none',
          overflow: 'hidden',
          border: '1px solid #cbd5e1',
          borderRadius: 8,
          marginTop: 8,
        }}
      />
      {!listVisible && (
        <p style={{ minHeight: '1.5em', fontSize: 14, margin: '6px 0' }}>
          {tooltip ||
            (props.overview
              ? 'Passa con il mouse su un settore per evidenziarlo, poi cliccalo per vedere i suoi posti. Ctrl + rotellina o due dita: zoom; trascina per spostarti.'
              : 'Clicca su un posto per sceglierlo. Ctrl + rotellina o due dita: zoom; trascina per spostarti.')}
        </p>
      )}
      {listVisible && props.overview && (
        <div
          aria-label="Settori della sala"
          style={{
            marginTop: 12,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
            gap: 8,
          }}
        >
          {sectors.map((sector) => (
            <button
              key={sector.id}
              type="button"
              disabled={!props.onSectorSelect}
              onClick={() => props.onSectorSelect?.(sector.id)}
              style={{
                textAlign: 'left',
                padding: 10,
                borderRadius: 6,
                border: '1px solid #94a3b8',
              }}
            >
              {describeSector(sector, props.edit)}
            </button>
          ))}
        </div>
      )}
      {listVisible && !props.overview && (
        <div aria-label="Posti disponibili" style={{ marginTop: 12 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
              gap: 8,
            }}
          >
            {seats.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE).map((seat) => (
              <button
                key={seat.seatId}
                type="button"
                aria-pressed={props.selectedIds.includes(seat.seatId)}
                disabled={!canSelect(seat, props)}
                onClick={(event) =>
                  props.onSelect(
                    seat.seatId,
                    props.edit ? event.shiftKey || event.ctrlKey || event.metaKey : true,
                  )
                }
                style={{
                  textAlign: 'left',
                  padding: 10,
                  borderRadius: 6,
                  border: props.selectedIds.includes(seat.seatId)
                    ? '3px solid #0f172a'
                    : '1px solid #94a3b8',
                }}
              >
                {describeSeat(seat, props.currency)}
              </button>
            ))}
          </div>
          <nav aria-label="Pagine dei posti" style={{ ...toolbarStyle, marginTop: 12 }}>
            <button
              type="button"
              disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)}
            >
              Posti precedenti
            </button>
            <span>
              Pagina {currentPage + 1} di {pageCount}
            </span>
            <button
              type="button"
              disabled={currentPage + 1 >= pageCount}
              onClick={() => setPage(currentPage + 1)}
            >
              Posti successivi
            </button>
          </nav>
        </div>
      )}
      <ul
        aria-label="Legenda della piantina"
        style={{
          display: 'flex',
          gap: 16,
          flexWrap: 'wrap',
          listStyle: 'none',
          padding: 0,
          fontSize: 14,
        }}
      >
        {categories.map((category) => (
          <li key={category.id}>
            <Swatch color={category.color} />
            {category.name}
          </li>
        ))}
        {props.overview && !props.edit && (
          <>
            <li>
              <Swatch color={HELD_COLOR} />
              Riservato
            </li>
            <li>
              <Swatch color={SOLD_COLOR} />
              Venduto
            </li>
            <li>
              <Swatch color={SOLD_OUT_COLOR} area />
              Settore esaurito
            </li>
          </>
        )}
        {!props.overview && (
          <>
            <li>
              <Swatch color={0x0f172a} ring />
              Selezionato
            </li>
            <li>
              <Swatch color={HELD_COLOR} />
              Riservato
            </li>
            <li>
              <Swatch color={SOLD_COLOR} />
              Venduto o non disponibile (×)
            </li>
          </>
        )}
      </ul>
    </section>
  );
}
