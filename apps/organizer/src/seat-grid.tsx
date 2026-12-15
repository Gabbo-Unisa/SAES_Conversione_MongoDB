import { useState } from 'react';
import { Field, Select } from '@eventflow/ui';
import type { Schemas } from './api';
import { createGridMap, createSectorMap, toSectorMap } from '@eventflow/seat-map';
import { VenueEditor } from './venue/editor';
import { SectorEditor } from './venue/sectors';
import { theaterLayout } from './venue/theater';

type Layout = NonNullable<Schemas['EventConfiguration']['layout']>;
type Category = { id: string; name: string; price: string };
export function SeatGrid({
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
  const [mode, setMode] = useState('category');
  const [visual, setVisual] = useState(Boolean(layout.map));
  const [categoryId, setCategoryId] = useState(layout.defaultCategoryId);
  const overrides = new Map(layout.overrides.map((seat) => [`${seat.row}:${seat.number}`, seat]));
  const validSize =
    Number.isInteger(layout.rows) &&
    Number.isInteger(layout.columns) &&
    layout.rows > 0 &&
    layout.columns > 0 &&
    layout.rows <= 50 &&
    layout.columns <= 50 &&
    layout.rows * layout.columns <= 1000;
  function resize(rows: number, columns: number) {
    onChange({
      ...layout,
      rows,
      columns,
      overrides: layout.overrides.filter((seat) => seat.row <= rows && seat.number <= columns),
    });
  }
  function changeSeat(row: number, number: number) {
    const previous = overrides.get(`${row}:${number}`) ?? {
      row,
      number,
      categoryId: layout.defaultCategoryId,
      disabled: false,
    };
    const selected = categories.some((category) => category.id === categoryId)
      ? categoryId
      : layout.defaultCategoryId;
    const seat =
      mode === 'availability'
        ? { ...previous, disabled: !previous.disabled }
        : { ...previous, categoryId: selected };
    onChange({
      ...layout,
      overrides: [
        ...layout.overrides.filter((item) => item.row !== row || item.number !== number),
        seat,
      ],
    });
  }
  /** Trasforma la sala in una mappa a settori: i posti attuali diventano il settore A. */
  function convertToSectors() {
    const sector = { id: 'A', label: 'Settore A', rows: layout.rows, columns: layout.columns };
    onChange({
      ...layout,
      map: layout.map ? toSectorMap(layout.map, sector) : createSectorMap([sector]),
      overrides: layout.overrides.map((seat) => ({ ...seat, sectorId: 'A' })),
    });
  }
  if (layout.map?.sectors?.length)
    return (
      <fieldset className="configuration-section">
        <legend>Mappa dei posti</legend>
        <SectorEditor
          key={categories.map((category) => category.id).join(',')}
          layout={layout}
          categories={categories}
          onChange={onChange}
          disabled={disabled}
        />
      </fieldset>
    );
  return (
    <fieldset className="configuration-section">
      <legend>Mappa dei posti</legend>
      <p className="muted">
        Questa sala non è divisa in settori ed è limitata a 1.000 posti. Con i settori arrivi a
        20.000 posti e i clienti scelgono prima il settore, poi il posto.
      </p>
      <button type="button" onClick={convertToSectors} disabled={!validSize || disabled}>
        Passa alla mappa a settori
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() =>
          onChange(
            theaterLayout(
              layout.defaultCategoryId,
              new Set(categories.map((category) => category.id)),
            ),
          )
        }
      >
        Usa la sala ad anfiteatro
      </button>
      <button
        type="button"
        onClick={() => {
          if (!visual && !layout.map && validSize)
            onChange({ ...layout, map: createGridMap(layout.rows, layout.columns) });
          setVisual(!visual);
        }}
        disabled={!validSize}
      >
        {visual ? 'Apri la griglia dei posti' : 'Apri l’editor della sala'}
      </button>
      {visual && layout.map ? (
        <VenueEditor
          key={categories.map((category) => category.id).join(',')}
          layout={layout}
          categories={categories}
          onChange={onChange}
          disabled={disabled}
        />
      ) : (
        <>
          <div className="grid-tools">
            <Field
              label="File"
              type="number"
              min={1}
              max={50}
              required
              disabled={Boolean(layout.map)}
              value={layout.rows}
              onChange={(event) => resize(Number(event.target.value), layout.columns)}
            />
            <Field
              label="Posti per fila"
              type="number"
              min={1}
              max={50}
              required
              disabled={Boolean(layout.map)}
              value={layout.columns}
              onChange={(event) => resize(layout.rows, Number(event.target.value))}
            />
            <Select
              label="Categoria predefinita"
              value={layout.defaultCategoryId}
              onChange={(event) => onChange({ ...layout, defaultCategoryId: event.target.value })}
            >
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </div>
          <p className="muted">
            Fino a 1.000 posti. Scegli un’azione, poi clicca su un posto. I pulsanti funzionano
            anche da tastiera; × indica un posto disattivato.
          </p>
          {layout.map && (
            <p className="muted">Dimensioni e disposizione si cambiano nell’editor della sala.</p>
          )}
          <div className="grid-tools">
            <Select
              label="Azione sul posto"
              value={mode}
              onChange={(event) => setMode(event.target.value)}
            >
              <option value="category">Assegna una categoria</option>
              <option value="availability">Attiva o disattiva</option>
            </Select>
            {mode === 'category' && (
              <Select
                label="Categoria da assegnare"
                value={
                  categories.some((category) => category.id === categoryId)
                    ? categoryId
                    : layout.defaultCategoryId
                }
                onChange={(event) => setCategoryId(event.target.value)}
              >
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            )}
          </div>
          {!validSize ? (
            <p role="alert">
              Indica da 1 a 50 file e posti per fila, per un totale di al massimo 1.000 posti.
            </p>
          ) : (
            <div
              className="seat-scroll"
              role="region"
              aria-label="Editor della mappa dei posti"
              tabIndex={0}
            >
              <div
                className="seat-editor"
                style={{ gridTemplateColumns: `repeat(${layout.columns}, 42px)` }}
              >
                {Array.from({ length: layout.rows * layout.columns }, (_, index) => {
                  const row = Math.floor(index / layout.columns) + 1,
                    number = (index % layout.columns) + 1;
                  const change = overrides.get(`${row}:${number}`);
                  const selectedCategory = change?.categoryId ?? layout.defaultCategoryId;
                  const categoryIndex = categories.findIndex(
                    (category) => category.id === selectedCategory,
                  );
                  const name = categories[categoryIndex]?.name ?? 'Senza categoria';
                  return (
                    <button
                      type="button"
                      className={`seat-cell tone-${Math.max(categoryIndex, 0) % 4}`}
                      key={`${row}:${number}`}
                      aria-pressed={Boolean(change?.disabled)}
                      aria-label={`Fila ${row}, posto ${number}, ${name}${change?.disabled ? ', disattivato' : ''}`}
                      title={`Fila ${row}, posto ${number} · ${name}`}
                      onClick={() => changeSeat(row, number)}
                    >
                      {change?.disabled ? '×' : `${row}.${number}`}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <p role="status" className="muted">
            Posti attivi:{' '}
            {Math.max(
              0,
              layout.rows * layout.columns -
                layout.overrides.filter((seat) => seat.disabled).length,
            )}
          </p>
        </>
      )}
    </fieldset>
  );
}
