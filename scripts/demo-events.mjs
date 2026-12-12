/**
 * Eventi di esempio con sale a settori quadrati (griglie di file dritte), pubblicati
 * dall'organizzatore di prova come farebbe dal sito:
 *   docker compose run --rm demo-events
 *
 * Lo script entra con l'account "owner" (gestore di "Organizzatore Demo", password nel file
 * DEMO_USERS_FILE), crea la bozza, la configura, carica la locandina e pubblica. Usa le stesse API
 * del sito, quindi valgono tutti i controlli di Event. Se un evento con lo stesso titolo esiste
 * già, lo salta: si può lanciare più volte.
 *
 * Eventi:
 * - "Concerto d'inverno all'Auditorium": palco in alto, tre settori di platea e tre di galleria;
 * - "Finale del torneo di pallavolo": campo al centro e otto settori quadrati tutto intorno.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  COVER_UPLOAD_FIELD,
  SECTOR_LABEL_SPACE,
  SECTOR_MARGIN,
  venueMapSchema,
  venueSeatId,
} from '../packages/event-contracts/dist/index.js';
import { SEAT_SPACING, sectorBlockSize } from '../packages/seat-map/dist/geometry.js';

// sharp è una dipendenza di Event, che lo usa per controllare le locandine.
const sharp = createRequire(resolve('services/events/package.json'))('sharp');

const ORGANIZER = 'Organizzatore Demo';
const GAP = 40;
const PUBLISH_TIMEOUT_MS = 60_000;
const env = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`Manca la variabile ${name}`);
  return value;
};
const origin = env('PUBLIC_ORIGIN');

// ---------------------------------------------------------------------------------------------
// Piantine
// ---------------------------------------------------------------------------------------------

/** Un settore a griglia; `box` è l'angolo in alto a sinistra del suo riquadro. */
function gridSector({ id, label, size }, box) {
  const left = box.x + SECTOR_MARGIN,
    top = box.y + SECTOR_MARGIN + SECTOR_LABEL_SPACE;
  const seats = [];
  for (let row = 1; row <= size; row++)
    for (let number = 1; number <= size; number++)
      seats.push({
        seatId: venueSeatId(id, row, number),
        x: left + (number - 1) * SEAT_SPACING,
        y: top + (row - 1) * SEAT_SPACING,
        rotation: 0,
      });
  return { sector: { id, label, rows: size, columns: size }, seats };
}

function venueMap(width, height, parts, features) {
  const map = venueMapSchema.parse({
    version: 1,
    width,
    height,
    sectors: parts.map((part) => part.sector),
    seats: parts.flatMap((part) => part.seats),
    features,
  });
  return map;
}

/** Palco in alto, tre settori di platea (8 × 8) e dietro tre di galleria (10 × 10). */
function auditoriumMap() {
  const front = sectorBlockSize(8, 8),
    back = sectorBlockSize(10, 10);
  const backWidth = back.width * 3 + GAP * 2,
    frontWidth = front.width * 3 + GAP * 2;
  const width = backWidth + GAP * 2;
  const frontY = 70 + GAP,
    backY = frontY + front.height + GAP;
  const parts = [
    ...[
      ['A', 'Platea A'],
      ['B', 'Platea B'],
      ['C', 'Platea C'],
    ].map(([id, label], i) =>
      gridSector(
        { id, label, size: 8 },
        { x: GAP + (backWidth - frontWidth) / 2 + i * (front.width + GAP), y: frontY },
      ),
    ),
    ...[
      ['D', 'Galleria D'],
      ['E', 'Galleria E'],
      ['F', 'Galleria F'],
    ].map(([id, label], i) =>
      gridSector({ id, label, size: 10 }, { x: GAP + i * (back.width + GAP), y: backY }),
    ),
  ];
  const stage = { id: 'stage', kind: 'stage', label: 'Palco', x: 30, y: 20, width: width - 60 };
  return venueMap(width, backY + back.height + GAP, parts, [{ ...stage, height: 50 }]);
}

/**
 * Arena: il campo al centro di una griglia 3 × 3. Ai lati quattro tribune (10 × 10), negli angoli
 * quattro settori più piccoli (6 × 6), spinti verso il campo.
 */
function arenaMap() {
  const cell = sectorBlockSize(10, 10),
    corner = sectorBlockSize(6, 6);
  const x = (column) => GAP + column * (cell.width + GAP);
  const y = (row) => GAP + row * (cell.height + GAP);
  const side = (id, label, column, row) =>
    gridSector({ id, label, size: 10 }, { x: x(column), y: y(row) });
  const angle = (id, label, column, row) =>
    gridSector(
      { id, label, size: 6 },
      {
        x: x(column) + (column === 0 ? cell.width - corner.width : 0),
        y: y(row) + (row === 0 ? cell.height - corner.height : 0),
      },
    );
  const parts = [
    side('N', 'Nord', 1, 0),
    side('S', 'Sud', 1, 2),
    side('O', 'Ovest', 0, 1),
    side('E', 'Est', 2, 1),
    angle('NO', 'Nord-Ovest', 0, 0),
    angle('NE', 'Nord-Est', 2, 0),
    angle('SO', 'Sud-Ovest', 0, 2),
    angle('SE', 'Sud-Est', 2, 2),
  ];
  // Campo di pallavolo: lungo il doppio di quanto è largo.
  const court = { width: 400, height: 200 };
  const features = [
    {
      id: 'court',
      kind: 'stage',
      label: 'Campo',
      x: x(1) + (cell.width - court.width) / 2,
      y: y(1) + (cell.height - court.height) / 2,
      ...court,
    },
  ];
  return venueMap(x(3), y(3), parts, features);
}

/** Categoria di ogni posto diversa da quella predefinita. */
function overrides(map, categoryOf, defaultCategoryId) {
  const sizes = new Map(map.sectors.map((sector) => [sector.id, sector.rows]));
  const result = [];
  for (const sector of map.sectors)
    for (let row = 1; row <= sector.rows; row++)
      for (let number = 1; number <= sector.columns; number++) {
        const categoryId = categoryOf(sector.id, row, number, sizes.get(sector.id));
        if (categoryId !== defaultCategoryId)
          result.push({ sectorId: sector.id, row, number, categoryId, disabled: false });
      }
  return result;
}

// ---------------------------------------------------------------------------------------------
// Eventi
// ---------------------------------------------------------------------------------------------

/** Orari nel fuso di Roma (inverno: UTC+1). */
const rome = (date, time) => new Date(`${date}T${time}:00+01:00`).toISOString();
const minus = (iso, minutes) => new Date(Date.parse(iso) - minutes * 60_000).toISOString();

function event({ date, start, end, categories, map, categoryOf, ...details }) {
  const { title, description, category, venueName, address } = details;
  const startsAt = rome(date, start),
    endsAt = rome(date, end);
  const defaultCategoryId = categories[1].id;
  return {
    title,
    description,
    category,
    configuration: {
      venueName,
      city: 'Salerno',
      address,
      timeZone: 'Europe/Rome',
      startsAt,
      endsAt,
      // Vendita aperta da subito fino a mezz'ora prima dell'inizio.
      salesStartsAt: new Date().toISOString(),
      salesEndsAt: minus(startsAt, 30),
      currency: 'EUR',
      categories,
      layout: {
        rows: 1,
        columns: 1,
        defaultCategoryId,
        overrides: overrides(map, categoryOf, defaultCategoryId),
        map,
      },
    },
  };
}

const auditorium = auditoriumMap();
const arena = arenaMap();
const EVENTS = [
  event({
    title: 'Concerto d’inverno all’Auditorium',
    description:
      'Un concerto sinfonico per salutare l’inverno. La sala ha il palco in alto, tre settori di platea vicino al palco e tre settori di galleria più indietro, tutti a griglia.',
    category: 'Concerti',
    venueName: 'Auditorium del Porto',
    address: 'Via del Molo 1',
    date: '2027-01-16',
    start: '20:30',
    end: '23:00',
    categories: [
      { id: 'platea', name: 'Platea', priceMinor: 5500 },
      { id: 'galleria', name: 'Galleria', priceMinor: 3500 },
      { id: 'accessibile', name: 'Accessibile', priceMinor: 2000 },
    ],
    map: auditorium,
    // Platea nei settori A, B, C; i posti alle estremità della prima fila del settore B sono
    // accessibili; tutto il resto è galleria.
    categoryOf: (sector, row, number) =>
      sector === 'B' && row === 1 && (number <= 2 || number >= 7)
        ? 'accessibile'
        : ['A', 'B', 'C'].includes(sector)
          ? 'platea'
          : 'galleria',
  }),
  event({
    title: 'Finale del torneo di pallavolo',
    description:
      'La finale del torneo cittadino di pallavolo. Il campo è al centro dell’arena, con quattro tribune ai lati e quattro settori d’angolo, tutti a griglia.',
    category: 'Sport',
    venueName: 'Palazzetto dello Sport',
    address: 'Via dello Sport 10',
    date: '2027-02-06',
    start: '18:00',
    end: '20:30',
    categories: [
      { id: 'bordo', name: 'Bordo campo', priceMinor: 4000 },
      { id: 'tribuna', name: 'Tribuna', priceMinor: 2500 },
      { id: 'angolo', name: 'Angolo', priceMinor: 1800 },
    ],
    map: arena,
    // Bordo campo: le due file (o colonne) di ogni tribuna più vicine al campo.
    categoryOf: (sector, row, number, size) => {
      if (sector.length === 2) return 'angolo';
      const near =
        (sector === 'N' && row > size - 2) ||
        (sector === 'S' && row <= 2) ||
        (sector === 'O' && number > size - 2) ||
        (sector === 'E' && number <= 2);
      return near ? 'bordo' : 'tribuna';
    },
  }),
];

// ---------------------------------------------------------------------------------------------
// Locandina: la piantina stessa, con i colori delle categorie
// ---------------------------------------------------------------------------------------------

const COLORS = ['#f59e0b', '#38bdf8', '#a78bfa', '#34d399'];

async function cover({ configuration }) {
  const { map, overrides: changed, defaultCategoryId } = configuration.layout;
  const colors = new Map(configuration.categories.map((category, i) => [category.id, COLORS[i]]));
  const categoryOf = new Map(
    changed.map((seat) => [venueSeatId(seat.sectorId, seat.row, seat.number), seat.categoryId]),
  );
  const width = 1200,
    height = 675,
    padding = 60;
  const scale = Math.min((width - padding * 2) / map.width, (height - padding * 2) / map.height);
  const dx = (width - map.width * scale) / 2,
    dy = (height - map.height * scale) / 2;
  const at = (value, offset) => (offset + value * scale).toFixed(1);
  const shapes = [
    ...map.features.map(
      (feature) =>
        `<rect x="${at(feature.x, dx)}" y="${at(feature.y, dy)}" width="${(feature.width * scale).toFixed(1)}" height="${(feature.height * scale).toFixed(1)}" rx="8" fill="#e2e8f0" opacity="0.9"/>`,
    ),
    ...map.seats.map(
      (seat) =>
        `<circle cx="${at(seat.x, dx)}" cy="${at(seat.y, dy)}" r="${(13 * scale).toFixed(1)}" fill="${colors.get(categoryOf.get(seat.seatId) ?? defaultCategoryId)}"/>`,
    ),
  ];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#1e1b4b"/><stop offset="1" stop-color="#0f172a"/>
  </linearGradient></defs>
  <rect width="${width}" height="${height}" fill="url(#g)"/>
  ${shapes.join('\n  ')}
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

// ---------------------------------------------------------------------------------------------
// Chiamate al sito, come il browser dell'organizzatore
// ---------------------------------------------------------------------------------------------

async function signIn() {
  const users = JSON.parse(readFileSync(env('DEMO_USERS_FILE'), 'utf8'));
  const owner = users.find((user) => user.username === 'owner');
  if (!owner) throw new Error('Account "owner" non trovato nel file degli account di prova');
  const response = await fetch(`${env('IDENTITY_URL')}/api/v1/identity/sign-in/email`, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json', 'x-real-ip': '127.0.0.1' },
    body: JSON.stringify({ email: owner.email, password: owner.password }),
    redirect: 'manual',
  });
  if (response.status !== 200) throw new Error(`Accesso non riuscito (${response.status})`);
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
  const session = await (await call('/api/v1/auth/session', { cookie })).json();
  if (!session.user) throw new Error('Sessione non valida dopo l’accesso');
  return { cookie, csrf: session.csrfToken };
}

async function call(path, { cookie, csrf, method = 'GET', json, form } = {}) {
  const response = await fetch(`${env('BFF_URL')}${path}`, {
    method,
    headers: {
      origin,
      cookie,
      ...(csrf ? { 'x-csrf-token': csrf } : {}),
      ...(json ? { 'content-type': 'application/json' } : {}),
    },
    ...(json ? { body: JSON.stringify(json) } : form ? { body: form } : {}),
    redirect: 'manual',
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 500)}`);
  }
  return response;
}

/**
 * Crea e pubblica l'evento. Con `existing` (una bozza rimasta da un lancio interrotto) riparte da
 * quella invece di crearne un'altra.
 */
async function publishEvent(session, organizationId, input, existing) {
  const base = `/api/v1/organizations/${organizationId}/events`;
  const draft =
    existing ??
    (await (
      await call(base, {
        ...session,
        method: 'POST',
        json: details(input),
      })
    ).json());
  const path = `${base}/${draft.id}`;
  if (!draft.publication) await prepare(session, path, input);
  // La pubblicazione è asincrona: Event aspetta che la prenotazione prepari i posti.
  const deadline = Date.now() + PUBLISH_TIMEOUT_MS;
  for (;;) {
    const state = (await (await call(path, session)).json()).publication?.state;
    if (state === 'PUBLISHED') return draft.id;
    if (state === 'FAILED' || Date.now() > deadline)
      throw new Error(`Pubblicazione di "${input.title}" non riuscita (${state})`);
    await sleep(1_000);
  }
}

const details = ({ title, description, categoryId }) => ({ title, description, categoryId });

/** Dati, configurazione, locandina e richiesta di pubblicazione. */
async function prepare(session, path, input) {
  const saved = await (
    await call(path, { ...session, method: 'PATCH', json: details(input) })
  ).json();
  await call(`${path}/configuration`, {
    ...session,
    method: 'PUT',
    json: { revision: saved.revision, configuration: input.configuration },
  });
  const form = new FormData();
  form.append(
    COVER_UPLOAD_FIELD,
    new Blob([await cover(input)], { type: 'image/png' }),
    'locandina.png',
  );
  await call(`${path}/cover`, { ...session, method: 'POST', form });
  const current = await (await call(path, session)).json();
  await call(`${path}/publication`, {
    ...session,
    method: 'POST',
    json: { revision: current.revision },
  });
}

const session = await signIn();
const { organizations } = await (await call('/api/v1/organizations', session)).json();
const organization = organizations.find((item) => item.name === ORGANIZER);
if (!organization) throw new Error(`Organizzatore "${ORGANIZER}" non trovato`);
const { events } = await (
  await call(`/api/v1/organizations/${organization.id}/events`, session)
).json();
const { categories } = await (await call('/api/v1/event-categories', session)).json();
// Se l'amministratore ha rinominato o tolto la categoria, si usa la prima attiva.
const categoryId = (name) => (categories.find((item) => item.name === name) ?? categories[0])?.id;
for (const example of EVENTS) {
  const input = { ...example, categoryId: categoryId(example.category) };
  const seats = input.configuration.layout.map.seats.length;
  const existing = events.find((item) => item.title === input.title);
  if (existing?.publication?.state === 'PUBLISHED') {
    console.log(`Già presente: ${input.title}`);
    continue;
  }
  const id = await publishEvent(session, organization.id, input, existing);
  console.log(`Pubblicato: ${input.title} (${seats} posti) → ${origin}/events/${id}`);
}
