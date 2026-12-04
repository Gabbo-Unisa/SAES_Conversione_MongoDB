import { useMemo, useState } from 'react';
import { Alert, Button, Field, Select } from '@eventflow/ui';
import {
  addArcSector,
  addSector,
  moveSector,
  nextArcShape,
  nextSectorId,
  rebuildSector,
  removeSector,
  renameSector,
  rotateSector,
  VenueMapView,
} from '@eventflow/seat-map';
import {
  MAX_SEATS_PER_ROW,
  MAX_SECTOR_ARC_DEGREES,
  MAX_SECTOR_LABEL_LENGTH,
  MAX_VENUE_MAP_DIMENSION,
  MAX_VENUE_ROWS,
  MAX_VENUE_SEATS,
  MAX_VENUE_SECTORS,
  MIN_SECTOR_ARC_RADIUS,
  seatsInRow,
  sectorSeatCount,
  sectorTitle,
  venueMapSchema,
  type VenueMap,
  type VenueSector,
} from '@eventflow/event-contracts';
import { VenueEditor } from './editor';
import { MapDimensions, VenueFeatures } from './features';
import { editorSeats, type Category, type Layout } from './model';
import { theaterLayout } from './theater';

const STEP = 40;
const count = (sectors: readonly VenueSector[]) =>
  sectors.reduce((sum, sector) => sum + sectorSeatCount(sector), 0);
const validGrid = (rows: number, columns: number) =>
  Number.isInteger(rows) &&
  Number.isInteger(columns) &&
  rows >= 1 &&
  columns >= 1 &&
  rows <= MAX_VENUE_ROWS &&
  columns <= MAX_SEATS_PER_ROW;
const validRows = (rows: number) => Number.isInteger(rows) && rows >= 1 && rows <= MAX_VENUE_ROWS;
const round1 = (value: number) => Math.round(value * 10) / 10;
const seatLimit = `La sala può avere al massimo ${MAX_VENUE_SEATS.toLocaleString('it-IT')} posti.`;

/** "12 file da 20 posti" oppure, nei settori curvi, "12 file, da 9 a 27 posti per fila". */
export function describeRows(sector: VenueSector) {
  if (!sector.rowSeats) return `${sector.rows} file da ${sector.columns} posti`;
  const min = Math.min(...sector.rowSeats),
    max = Math.max(...sector.rowSeats);
  return min === max
    ? `${sector.rows} file da ${max} posti`
    : `${sector.rows} file, da ${min} a ${max} posti per fila`;
}

/**
 * Sala divisa in settori, curvi attorno al palco oppure a griglia. La mappa generale mostra la
 * forma di ogni settore: da qui si aggiungono, si spostano e si modificano i settori. Aprendo un
 * settore si lavora sui suoi posti.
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
  const [draft, setDraft] = useState(() => ({
    label: '',
    rows: 6,
    columns: 20,
    curved: sectors.some((sector) => sector.shape),
  }));
  const [arc, setArc] = useState(() => {
    const shape = nextArcShape(map);
    return { radius: shape.radius, start: shape.start, end: shape.end };
  });
  const seats = useMemo(() => editorSeats(layout, categories), [layout, categories]);
  const total = count(sectors);
  const open = sectors.find((sector) => sector.id === focus);

  /** Applica una modifica alla piantina solo se la piantina resta valida. */
  function apply(
    change: () => VenueMap,
    overrides?: (next: VenueMap) => Layout['overrides'],
  ): VenueMap | undefined {
    if (disabled) return undefined;
    try {
      const next = change();
      if (count(next.sectors ?? []) > MAX_VENUE_SEATS) {
        setError(seatLimit);
        return undefined;
      }
      const parsed = venueMapSchema.safeParse(next);
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Controlla la piantina della sala.');
        return undefined;
      }
      onChange({ ...layout, map: next, overrides: overrides ? overrides(next) : layout.overrides });
      setError('');
      return next;
    } catch (cause) {
      setError(cause instanceof RangeError ? cause.message : 'Operazione non riuscita.');
      return undefined;
    }
  }
  /** Le personalizzazioni dei posti che non esistono più vanno tolte. */
  const keepExisting = (id: string) => (next: VenueMap) =>
    layout.overrides.filter((seat) => {
      if (seat.sectorId !== id) return true;
      const sector = next.sectors?.find((s) => s.id === id);
      return !!sector && seat.row <= sector.rows && seat.number <= seatsInRow(sector, seat.row);
    });
  function add() {
    const id = nextSectorId(map);
    const label = draft.label.trim() || id;
    if (draft.curved) {
      if (!validRows(draft.rows)) {
        setError('Un settore ha da 1 a 50 file.');
        return;
      }
      const next = apply(() =>
        addArcSector(map, {
          id,
          label,
          rows: draft.rows,
          shape: { ...nextArcShape(map), radius: arc.radius, start: arc.start, end: arc.end },
        }),
      );
      if (next) {
        setDraft({ ...draft, label: '' });
        setArc({ ...arc, radius: nextArcShape(next).radius });
      }
      return;
    }
    if (!validGrid(draft.rows, draft.columns)) {
      setError('Ogni settore ha da 1 a 50 file e da 1 a 50 posti per fila.');
      return;
    }
    if (apply(() => addSector(map, { id, label, rows: draft.rows, columns: draft.columns })))
      setDraft({ ...draft, label: '' });
  }
  function restartFromTheater() {
    if (
      disabled ||
      !window.confirm('La piantina attuale verrà sostituita dalla sala ad anfiteatro. Continuare?')
    )
      return;
    onChange(
      theaterLayout(layout.defaultCategoryId, new Set(categories.map((category) => category.id))),
    );
    setFocus(null);
    setError('');
  }

  if (open)
    return (
      <section aria-label={sectorTitle(open.label)}>
        <div className="grid-tools">
          <Button type="button" variant="secondary" onClick={() => setFocus(null)}>
            ← Mappa generale
          </Button>
          <strong>
            {sectorTitle(open.label)} · {describeRows(open)}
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
        La sala è divisa in settori, curvi attorno al palco oppure a griglia. Passa con il mouse su
        un settore per evidenziarlo e cliccalo, oppure usa «Apri il settore», per modificarne i
        posti e le categorie. I clienti vedranno la stessa mappa: prima scelgono il settore, poi il
        posto.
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
      <div className="grid-tools">
        <Button type="button" variant="secondary" disabled={disabled} onClick={restartFromTheater}>
          Ricomincia dalla sala ad anfiteatro
        </Button>
      </div>
      <ul className="sector-list" aria-label="Elenco dei settori">
        {sectors.map((sector) => (
          <SectorRow
            key={`${sector.id}:${sector.label}:${sector.rows}:${sector.columns}:${JSON.stringify(sector.shape ?? null)}`}
            sector={sector}
            disabled={disabled}
            canRemove={sectors.length > 1}
            onOpen={() => setFocus(sector.id)}
            onApply={(next) => {
              const same =
                next.rows === sector.rows &&
                next.columns === sector.columns &&
                JSON.stringify(next.shape) === JSON.stringify(sector.shape);
              if (same) apply(() => renameSector(map, sector.id, next.label));
              else apply(() => rebuildSector(map, next), keepExisting(sector.id));
            }}
            onMove={(dx, dy) => apply(() => moveSector(map, sector.id, dx, dy))}
            onRotate={(degrees) => apply(() => rotateSector(map, sector.id, degrees))}
            onRemove={() =>
              apply(
                () => removeSector(map, sector.id),
                () => layout.overrides.filter((seat) => seat.sectorId !== sector.id),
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
          <Select
            label="Forma"
            value={draft.curved ? 'arc' : 'grid'}
            onChange={(e) => setDraft({ ...draft, curved: e.target.value === 'arc' })}
          >
            <option value="arc">Curvo, attorno al palco</option>
            <option value="grid">A griglia, file dritte</option>
          </Select>
          <Field
            label="Nome del settore"
            maxLength={MAX_SECTOR_LABEL_LENGTH}
            placeholder={`Per esempio: Galleria, Platea, ${nextSectorId(map)}`}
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
          {draft.curved ? (
            <ArcFields value={arc} onChange={setArc} />
          ) : (
            <Field
              label="Posti per fila"
              type="number"
              min={1}
              max={MAX_SEATS_PER_ROW}
              value={draft.columns}
              onChange={(e) => setDraft({ ...draft, columns: Number(e.target.value) })}
            />
          )}
          <Button type="button" onClick={add}>
            Aggiungi il settore
          </Button>
        </div>
        <p className="muted">
          {draft.curved
            ? 'Il settore curvo gira attorno al centro del palco: gli angoli si misurano da lì (0 a destra, 90 in basso, 180 a sinistra). Le file più lontane dal palco hanno più posti. La distanza proposta mette il settore dietro quelli che ci sono già.'
            : `Ogni settore a griglia ha al massimo ${MAX_VENUE_ROWS} file e ${MAX_SEATS_PER_ROW} posti per fila.`}{' '}
          Al massimo {MAX_VENUE_SECTORS} settori.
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

type ArcValue = { radius: number; start: number; end: number };

/** Distanza dal palco e angoli di un settore curvo. */
function ArcFields({ value, onChange }: { value: ArcValue; onChange: (value: ArcValue) => void }) {
  return (
    <>
      <Field
        label="Distanza della prima fila dal centro del palco"
        type="number"
        min={MIN_SECTOR_ARC_RADIUS}
        max={MAX_VENUE_MAP_DIMENSION}
        step={10}
        value={value.radius}
        onChange={(e) => onChange({ ...value, radius: Number(e.target.value) })}
      />
      <Field
        label="Angolo iniziale (gradi)"
        type="number"
        min={-360}
        max={360}
        value={value.start}
        onChange={(e) => onChange({ ...value, start: Number(e.target.value) })}
      />
      <Field
        label="Angolo finale (gradi)"
        type="number"
        min={-360}
        max={360}
        value={value.end}
        onChange={(e) => onChange({ ...value, end: Number(e.target.value) })}
      />
    </>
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
  onApply: (next: VenueSector) => void;
  onMove: (dx: number, dy: number) => void;
  onRotate: (degrees: number) => void;
  onRemove: () => void;
}) {
  const shape = sector.shape;
  const initialArc = {
    radius: Math.round(shape?.radius ?? 0),
    start: round1(shape?.start ?? 0),
    end: round1(shape?.end ?? 0),
  };
  const [label, setLabel] = useState(sector.label);
  const [rows, setRows] = useState(sector.rows);
  const [columns, setColumns] = useState(sector.columns);
  const [arc, setArc] = useState(initialArc);
  const arcChanged =
    arc.radius !== initialArc.radius ||
    arc.start !== initialArc.start ||
    arc.end !== initialArc.end;
  const changed =
    label.trim() !== sector.label ||
    rows !== sector.rows ||
    (shape ? arcChanged : columns !== sector.columns);
  const valid = shape
    ? validRows(rows) &&
      arc.end > arc.start &&
      arc.end - arc.start <= MAX_SECTOR_ARC_DEGREES &&
      arc.radius >= MIN_SECTOR_ARC_RADIUS
    : validGrid(rows, columns);
  function submit() {
    if (shape)
      onApply({
        ...sector,
        label: label.trim(),
        rows,
        // Solo i valori cambiati: gli altri restano esatti, senza arrotondamenti.
        shape: {
          ...shape,
          radius: arc.radius === initialArc.radius ? shape.radius : arc.radius,
          start: arc.start === initialArc.start ? shape.start : arc.start,
          end: arc.end === initialArc.end ? shape.end : arc.end,
        },
      });
    else onApply({ ...sector, label: label.trim(), rows, columns });
  }
  return (
    <li className="sector-row">
      <fieldset disabled={disabled} className="configuration-section">
        <legend>
          {sectorTitle(sector.label)} (codice {sector.id}) ·{' '}
          {sectorSeatCount(sector).toLocaleString('it-IT')} posti · {describeRows(sector)}
          {shape ? ', curvo' : ''}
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
          {shape ? (
            <ArcFields value={arc} onChange={setArc} />
          ) : (
            <Field
              label="Posti per fila"
              type="number"
              min={1}
              max={MAX_SEATS_PER_ROW}
              value={columns}
              onChange={(e) => setColumns(Number(e.target.value))}
            />
          )}
          <Button type="button" disabled={!changed || !label.trim() || !valid} onClick={submit}>
            Applica
          </Button>
        </div>
        {(rows !== sector.rows || (shape ? arcChanged : columns !== sector.columns)) && (
          <p className="muted">
            {shape
              ? 'Cambiando file, distanza o angoli, i posti del settore vengono rifatti.'
              : 'Cambiando file o posti per fila, la griglia del settore viene rifatta.'}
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
          <Button
            type="button"
            variant="secondary"
            title={shape ? 'Gira il settore attorno al palco' : undefined}
            onClick={() => onRotate(-15)}
          >
            Ruota di −15°
          </Button>
          <Button
            type="button"
            variant="secondary"
            title={shape ? 'Gira il settore attorno al palco' : undefined}
            onClick={() => onRotate(15)}
          >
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
