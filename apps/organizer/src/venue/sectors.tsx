import { useMemo, useState } from 'react';
import { Alert, Button, Field } from '@eventflow/ui';
import {
  addSector,
  moveSeats,
  nextSectorId,
  rebuildSector,
  removeSector,
  renameSector,
  rotateSeats,
  sectorSeatIds,
  VenueMapView,
} from '@eventflow/seat-map';
import {
  MAX_SEATS_PER_ROW,
  MAX_SECTOR_LABEL_LENGTH,
  MAX_VENUE_ROWS,
  MAX_VENUE_SEATS,
  MAX_VENUE_SECTORS,
  venueMapSchema,
  type VenueMap,
  type VenueSector,
} from '@eventflow/event-contracts';
import { VenueEditor } from './editor';
import { MapDimensions, VenueFeatures } from './features';
import { editorSeats, type Category, type Layout } from './model';

const STEP = 40;
const count = (sectors: readonly VenueSector[]) =>
  sectors.reduce((sum, sector) => sum + sector.rows * sector.columns, 0);
const validGrid = (rows: number, columns: number) =>
  Number.isInteger(rows) &&
  Number.isInteger(columns) &&
  rows >= 1 &&
  columns >= 1 &&
  rows <= MAX_VENUE_ROWS &&
  columns <= MAX_SEATS_PER_ROW;

/**
 * Sala divisa in settori. La mappa generale mostra un riquadro per settore: da qui si
 * aggiungono, si spostano e si modificano i settori. Aprendo un settore si lavora sui suoi posti.
 */
export function SectorEditor({
  layout,
  categories,
  onChange,
  disabled = false,
}: {
  layout: Layout;
  categories: Category[];
  onChange: (layout: Layout) => void;
  disabled?: boolean;
}) {
  const map = layout.map!;
  const sectors = map.sectors ?? [];
  const [focus, setFocus] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState({ label: '', rows: 10, columns: 20 });
  const seats = useMemo(() => editorSeats(layout, categories), [layout, categories]);
  const total = count(sectors);
  const open = sectors.find((sector) => sector.id === focus);

  function apply(change: () => VenueMap, overrides = layout.overrides) {
    if (disabled) return;
    try {
      const next = change();
      const parsed = venueMapSchema.safeParse(next);
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Controlla la piantina della sala.');
        return;
      }
      onChange({ ...layout, map: next, overrides });
      setError('');
    } catch (cause) {
      setError(cause instanceof RangeError ? cause.message : 'Operazione non riuscita.');
    }
  }
  function add() {
    if (!validGrid(draft.rows, draft.columns)) {
      setError('Ogni settore ha da 1 a 50 file e da 1 a 50 posti per fila.');
      return;
    }
    if (total + draft.rows * draft.columns > MAX_VENUE_SEATS) {
      setError(`La sala può avere al massimo ${MAX_VENUE_SEATS.toLocaleString('it-IT')} posti.`);
      return;
    }
    const id = nextSectorId(map);
    apply(() =>
      addSector(map, {
        id,
        label: draft.label.trim() || `Settore ${id}`,
        rows: draft.rows,
        columns: draft.columns,
      }),
    );
    setDraft({ ...draft, label: '' });
  }

  if (open)
    return (
      <section aria-label={`Settore ${open.label}`}>
        <div className="grid-tools">
          <Button type="button" variant="secondary" onClick={() => setFocus(null)}>
            ← Mappa generale
          </Button>
          <strong>
            Settore {open.label} · {open.rows} file da {open.columns} posti
          </strong>
        </div>
        <VenueEditor
          key={open.id}
          layout={layout}
          categories={categories}
          onChange={onChange}
          disabled={disabled}
          focus={open.id}
        />
      </section>
    );

  return (
    <section className="venue-editor" aria-label="Settori della sala">
      <p className="muted">
        La sala è divisa in settori (tribune, curve, platea…). Clicca su un settore nella mappa
        generale, oppure su «Apri», per modificarne i posti. I clienti vedranno la stessa mappa:
        prima scelgono il settore, poi il posto.
      </p>
      <p role="status">
        Settori: {sectors.length} · Posti: {total.toLocaleString('it-IT')} su{' '}
        {MAX_VENUE_SEATS.toLocaleString('it-IT')}
      </p>
      {error && <Alert>{error}</Alert>}
      <VenueMapView
        map={map}
        seats={seats}
        selectedIds={[]}
        onSelect={() => {}}
        edit
        overview
        onSectorSelect={setFocus}
      />
      <ul className="sector-list" aria-label="Elenco dei settori">
        {sectors.map((sector) => (
          <SectorRow
            key={`${sector.id}:${sector.label}:${sector.rows}:${sector.columns}`}
            sector={sector}
            disabled={disabled}
            canRemove={sectors.length > 1}
            onOpen={() => setFocus(sector.id)}
            onApply={(label, rows, columns) => {
              if (rows === sector.rows && columns === sector.columns)
                apply(() => renameSector(map, sector.id, label));
              else if (total - sector.rows * sector.columns + rows * columns > MAX_VENUE_SEATS)
                setError(
                  `La sala può avere al massimo ${MAX_VENUE_SEATS.toLocaleString('it-IT')} posti.`,
                );
              else
                apply(
                  () => rebuildSector(map, { ...sector, label, rows, columns }),
                  // Le personalizzazioni dei posti che non esistono più vanno tolte.
                  layout.overrides.filter(
                    (seat) =>
                      seat.sectorId !== sector.id || (seat.row <= rows && seat.number <= columns),
                  ),
                );
            }}
            onMove={(dx, dy) => apply(() => moveSeats(map, sectorSeatIds(map, sector.id), dx, dy))}
            onRotate={(degrees) =>
              apply(() => rotateSeats(map, sectorSeatIds(map, sector.id), degrees))
            }
            onRemove={() =>
              apply(
                () => removeSector(map, sector.id),
                layout.overrides.filter((seat) => seat.sectorId !== sector.id),
              )
            }
          />
        ))}
      </ul>
      <fieldset
        className="configuration-section"
        disabled={disabled || sectors.length >= MAX_VENUE_SECTORS}
      >
        <legend>Aggiungi un settore</legend>
        <div className="grid-tools">
          <Field
            label="Nome del settore"
            maxLength={MAX_SECTOR_LABEL_LENGTH}
            placeholder={`Settore ${nextSectorId(map)}`}
            value={draft.label}
            onChange={(e) => setDraft({ ...draft, label: e.target.value })}
          />
          <Field
            label="File"
            type="number"
            min={1}
            max={MAX_VENUE_ROWS}
            value={draft.rows}
            onChange={(e) => setDraft({ ...draft, rows: Number(e.target.value) })}
          />
          <Field
            label="Posti per fila"
            type="number"
            min={1}
            max={MAX_SEATS_PER_ROW}
            value={draft.columns}
            onChange={(e) => setDraft({ ...draft, columns: Number(e.target.value) })}
          />
          <Button type="button" onClick={add}>
            Aggiungi il settore
          </Button>
        </div>
        <p className="muted">
          Fino a {MAX_VENUE_SECTORS} settori, ognuno con al massimo {MAX_VENUE_ROWS} file e{' '}
          {MAX_SEATS_PER_ROW} posti per fila.
        </p>
      </fieldset>
      <MapDimensions
        key={`${map.width}:${map.height}`}
        map={map}
        onChange={(next) => apply(() => next)}
      />
      <VenueFeatures map={map} onChange={(next) => apply(() => next)} sectorMode />
    </section>
  );
}

function SectorRow({
  sector,
  disabled,
  canRemove,
  onOpen,
  onApply,
  onMove,
  onRotate,
  onRemove,
}: {
  sector: VenueSector;
  disabled: boolean;
  canRemove: boolean;
  onOpen: () => void;
  onApply: (label: string, rows: number, columns: number) => void;
  onMove: (dx: number, dy: number) => void;
  onRotate: (degrees: number) => void;
  onRemove: () => void;
}) {
  const [label, setLabel] = useState(sector.label);
  const [rows, setRows] = useState(sector.rows);
  const [columns, setColumns] = useState(sector.columns);
  const changed =
    label.trim() !== sector.label || rows !== sector.rows || columns !== sector.columns;
  return (
    <li className="sector-row">
      <fieldset disabled={disabled} className="configuration-section">
        <legend>
          Settore {sector.id} · {(sector.rows * sector.columns).toLocaleString('it-IT')} posti
        </legend>
        <div className="grid-tools">
          <Field
            label="Nome"
            required
            maxLength={MAX_SECTOR_LABEL_LENGTH}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <Field
            label="File"
            type="number"
            min={1}
            max={MAX_VENUE_ROWS}
            value={rows}
            onChange={(e) => setRows(Number(e.target.value))}
          />
          <Field
            label="Posti per fila"
            type="number"
            min={1}
            max={MAX_SEATS_PER_ROW}
            value={columns}
            onChange={(e) => setColumns(Number(e.target.value))}
          />
          <Button
            type="button"
            disabled={!changed || !label.trim() || !validGrid(rows, columns)}
            onClick={() => onApply(label.trim(), rows, columns)}
          >
            Applica
          </Button>
        </div>
        {(rows !== sector.rows || columns !== sector.columns) && (
          <p className="muted">
            Cambiando file o posti per fila, la griglia del settore viene rifatta.
          </p>
        )}
        <div className="sector-actions">
          <Button type="button" onClick={onOpen}>
            Apri il settore
          </Button>
          {(
            [
              [-STEP, 0, '←', 'Sposta il settore a sinistra'],
              [STEP, 0, '→', 'Sposta il settore a destra'],
              [0, -STEP, '↑', 'Sposta il settore in alto'],
              [0, STEP, '↓', 'Sposta il settore in basso'],
            ] as const
          ).map(([dx, dy, symbol, title]) => (
            <Button
              key={title}
              type="button"
              variant="secondary"
              aria-label={title}
              title={title}
              onClick={() => onMove(dx, dy)}
            >
              {symbol}
            </Button>
          ))}
          <Button type="button" variant="secondary" onClick={() => onRotate(-15)}>
            Ruota di −15°
          </Button>
          <Button type="button" variant="secondary" onClick={() => onRotate(15)}>
            Ruota di +15°
          </Button>
          <Button type="button" variant="secondary" disabled={!canRemove} onClick={onRemove}>
            Elimina il settore
          </Button>
        </div>
      </fieldset>
    </li>
  );
}
