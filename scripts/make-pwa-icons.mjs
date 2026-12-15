/**
 * Disegna le icone delle due app installabili (PWA): un biglietto con la linea di strappo.
 * App Cliente: biglietto corallo su fondo scuro. App Staff: biglietto chiaro su fondo viola.
 * Uso: node scripts/make-pwa-icons.mjs <cartella-storefront> <cartella-organizer>
 * Nessuna libreria: le immagini PNG si scrivono a mano con zlib.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const SUPERSAMPLE = 4;
const hex = (value) => [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));

/** Il biglietto in coordinate 0..512: rettangolo arrotondato con due tacche e la linea di strappo. */
function ticket(x, y) {
  const [left, right, top, bottom, radius] = [96, 416, 168, 344, 28];
  const dx = Math.max(left + radius - x, 0, x - (right - radius));
  const dy = Math.max(top + radius - y, 0, y - (bottom - radius));
  const inside =
    x >= left && x <= right && y >= top && y <= bottom && dx * dx + dy * dy <= radius * radius;
  if (!inside) return 'outside';
  for (const cx of [left, right]) if ((x - cx) ** 2 + (y - 256) ** 2 <= 22 ** 2) return 'cut';
  // Linea di strappo: trattini verticali a un terzo dal bordo destro.
  if (x >= 296 && x <= 306 && y >= 190 && y <= 322 && (y - 190) % 30 < 16) return 'cut';
  return 'paper';
}

function pixel(x, y, colors) {
  const kind = ticket(x, y);
  return kind === 'paper' ? colors.paper : colors.background;
}

function render(size, colors) {
  const data = Buffer.alloc(size * (size * 4 + 1));
  const scale = 512 / size;
  for (let row = 0; row < size; row++) {
    data[row * (size * 4 + 1)] = 0;
    for (let column = 0; column < size; column++) {
      const sum = [0, 0, 0];
      for (let sy = 0; sy < SUPERSAMPLE; sy++)
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          const x = (column + (sx + 0.5) / SUPERSAMPLE) * scale;
          const y = (row + (sy + 0.5) / SUPERSAMPLE) * scale;
          pixel(x, y, colors).forEach((channel, i) => (sum[i] += channel));
        }
      const offset = row * (size * 4 + 1) + 1 + column * 4;
      sum.forEach((channel, i) => (data[offset + i] = Math.round(channel / SUPERSAMPLE ** 2)));
      data[offset + 3] = 255;
    }
  }
  return data;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, body) {
  const out = Buffer.alloc(body.length + 12);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, 'ascii');
  body.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, body.length + 8)), body.length + 8);
  return out;
}
function png(size, colors) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(render(size, colors), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const [storefront, organizer] = process.argv.slice(2);
if (!storefront || !organizer) throw new Error('Servono le due cartelle public');
const apps = [
  [storefront, 'app', { background: hex('#251a37'), paper: hex('#ff9f82') }],
  [organizer, 'staff', { background: hex('#674186'), paper: hex('#f7f4f2') }],
];
for (const [folder, name, colors] of apps) {
  const icons = join(folder, 'icons');
  mkdirSync(icons, { recursive: true });
  // 180: icona per la schermata Home di iPhone; 192 e 512: manifest. Il disegno sta nella zona
  // sicura, quindi le stesse immagini valgono anche come «maskable».
  for (const size of [180, 192, 512])
    writeFileSync(join(icons, `${name}-${size}.png`), png(size, colors));
}
