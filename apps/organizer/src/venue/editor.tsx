import { useMemo, useState, type KeyboardEvent } from 'react';
import { Alert, Button, Field, Select } from '@eventflow/ui';
import {
  createGridMap,
  moveSeats,
  rotateSeats,
  sectorSeatIds,
  VenueMapView,
} from '@eventflow/seat-map';
import { venueMapSchema, type VenueMap } from '@eventflow/event-contracts';
import {
  changeSeats,
  editorSeats,
  emptyHistory,
  remember,
  travel,
  type Category,
  type Layout,
} from './model';
import { MapDimensions, VenueFeatures } from './features';

export function VenueEditor({
  layout,
  categories,
  onChange,
  disabled = false,
  focus,
}: {
  layout: Layout;
  categories: Category[];
  onChange: (layout: Layout) => void;
  disabled?: boolean;
  /** Settore aperto: si vedono e si modificano solo i suoi posti. */
  focus?: string;
}) {
  const map = layout.map!;
  const sector = focus ? map.sectors?.find((item) => item.id === focus) : undefined;
  const seats = useMemo(() => editorSeats(layout, categories), [layout, categories]);
  const [selected, setSelected] = useState<string[]>([]),
    [history, setHistory] = useState(emptyHistory);
  const [error, setError] = useState(''),
    [tool, setTool] = useState<'pan' | 'select'>('select');
  const [category, setCategory] = useState(layout.defaultCategoryId),
    [row, setRow] = useState(1);
  const [rows, setRows] = useState(layout.rows),
    [columns, setColumns] = useState(layout.columns);
  function commit(next: Layout) {
    if (disabled || JSON.stringify(next) === JSON.stringify(layout)) return;
    const parsed = venueMapSchema.safeParse(next.map);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Controlla la piantina della sala.');
      return;
    }
    setHistory(remember(history, layout));
    onChange(next);
    setError('');
  }
  const changeMap = (next: VenueMap) => commit({ ...layout, map: next });
  function navigate(direction: 'undo' | 'redo') {
    if (disabled) return;
    const result = travel(history, layout, direction);
    if (!result) return;
    setHistory(result.history);
    const ids = new Set(result.value.map?.seats.map((seat) => seat.seatId));
    setSelected((current) => current.filter((id) => ids.has(id)));
    onChange(result.value);
    setError('');
  }
  function select(id: string, additive: boolean) {
    if (disabled) return;
    setSelected((current) =>
      additive
        ? current.includes(id)
          ? current.filter((value) => value !== id)
          : [...current, id]
        : [id],
    );
  }
  function keyboard(event: KeyboardEvent<HTMLElement>) {
    if ((event.target as HTMLElement).closest('input,select,textarea,[contenteditable]')) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      navigate(event.shiftKey ? 'redo' : 'undo');
    }
    if (event.key === 'Escape') setSelected([]);
  }
  const validGrid =
    Number.isInteger(rows) &&
    Number.isInteger(columns) &&
    rows > 0 &&
    columns > 0 &&
    rows <= 50 &&
    columns <= 50 &&
    rows * columns <= 1000;
  return (
    <section className="venue-editor" onKeyDown={keyboard} aria-label="Editor della sala">
      <p className="muted">
        Seleziona i posti con un clic o trascinando un riquadro. Shift aggiunge posti alla
        selezione. Trascina il gruppo o usa i pulsanti. Le modifiche si salvano con «Salva le
        impostazioni».
      </p>
      <div className="grid-tools">
        <Button type="button" disabled={!history.past.length} onClick={() => navigate('undo')}>
          Annulla l’azione
        </Button>
        <Button type="button" disabled={!history.future.length} onClick={() => navigate('redo')}>
          Ripeti l’azione
        </Button>
        <Select
          label="Strumento"
          value={tool}
          onChange={(e) => setTool(e.target.value as 'pan' | 'select')}
        >
          <option value="select">Seleziona e sposta i posti</option>
          <option value="pan">Sposta la piantina</option>
        </Select>
        <Button
          type="button"
          onClick={() =>
            setSelected(focus ? sectorSeatIds(map, focus) : map.seats.map((s) => s.seatId))
          }
        >
          {focus ? 'Seleziona tutto il settore' : 'Seleziona tutto'}
        </Button>
        <Button type="button" onClick={() => setSelected([])}>
          Deseleziona
        </Button>
      </div>
      <div className="grid-tools">
        <Field
          label="Fila da selezionare"
          type="number"
          min={1}
          max={sector?.rows ?? layout.rows}
          value={row}
          onChange={(e) => setRow(Number(e.target.value))}
        />
        <Button
          type="button"
          onClick={() =>
            setSelected(
              map.seats
                .filter((s) => s.seatId.startsWith(`${focus ? `${focus}-` : ''}r${row}-`))
                .map((s) => s.seatId),
            )
          }
        >
          Seleziona la fila
        </Button>
      </div>
      <p role="status">Posti selezionati: {selected.length}</p>
      {error && <Alert>{error}</Alert>}
      <VenueMapView
        map={map}
        seats={seats}
        selectedIds={selected}
        onSelect={select}
        edit
        {...(focus ? { focus } : {})}
        disabled={disabled}
        tool={tool}
        onMove={(ids, dx, dy) => changeMap(moveSeats(map, ids, dx, dy))}
        onBoxSelect={(ids, additive) =>
          setSelected((current) => (additive ? [...new Set([...current, ...ids])] : ids))
        }
      />
      <fieldset disabled={!selected.length} className="configuration-section">
        <legend>Posti selezionati</legend>
        <div className="grid-tools">
          {(
            [
              [-10, 0, 'Sposta a sinistra'],
              [10, 0, 'Sposta a destra'],
              [0, -10, 'Sposta in alto'],
              [0, 10, 'Sposta in basso'],
            ] as const
          ).map(([dx, dy, label]) => (
            <Button
              key={label}
              type="button"
              onClick={() => changeMap(moveSeats(map, selected, dx, dy))}
            >
              {label}
            </Button>
          ))}
          <Button type="button" onClick={() => changeMap(rotateSeats(map, selected, -15))}>
            Ruota di −15°
          </Button>
          <Button type="button" onClick={() => changeMap(rotateSeats(map, selected, 15))}>
            Ruota di +15°
          </Button>
        </div>
        <div className="grid-tools">
          <Select
            label="Categoria dei posti selezionati"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Button
            type="button"
            onClick={() => commit(changeSeats(layout, selected, { categoryId: category }))}
          >
            Assegna la categoria al gruppo
          </Button>
          <Button
            type="button"
            onClick={() => commit(changeSeats(layout, selected, { disabled: true }))}
          >
            Disattiva i posti
          </Button>
          <Button
            type="button"
            onClick={() => commit(changeSeats(layout, selected, { disabled: false }))}
          >
            Attiva i posti
          </Button>
        </div>
      </fieldset>
      {/* Con i settori, dimensioni, oggetti e griglie si cambiano dalla mappa generale. */}
      {!focus && (
        <MapDimensions key={`${map.width}:${map.height}`} map={map} onChange={changeMap} />
      )}
      {!focus && <VenueFeatures map={map} onChange={changeMap} />}
      {!focus && (
        <fieldset className="configuration-section">
          <legend>Ricostruisci le file</legend>
          <p className="muted">
            Sostituisce la disposizione e gli oggetti della piantina. Le categorie dei posti salvati
            restano. L’azione si può annullare.
          </p>
          <div className="grid-tools">
            <Field
              label="File nella nuova piantina"
              type="number"
              min={1}
              max={50}
              value={rows}
              onChange={(e) => setRows(Number(e.target.value))}
            />
            <Field
              label="Posti per fila nella nuova piantina"
              type="number"
              min={1}
              max={50}
              value={columns}
              onChange={(e) => setColumns(Number(e.target.value))}
            />
            <Button
              type="button"
              disabled={!validGrid}
              onClick={() => {
                commit({
                  ...layout,
                  rows,
                  columns,
                  map: createGridMap(rows, columns),
                  overrides: layout.overrides.filter((s) => s.row <= rows && s.number <= columns),
                });
                setSelected([]);
              }}
            >
              Crea le file
            </Button>
          </div>
          {!validGrid && (
            <p role="alert">Da 1 a 50 file e posti, per un totale di al massimo 1.000.</p>
          )}
        </fieldset>
      )}
    </section>
  );
}
