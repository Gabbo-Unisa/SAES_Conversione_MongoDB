import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import loaded from '../app/manifest.ts';

// Sotto tsx l'esportazione di default può arrivare annidata (modulo CommonJS).
const manifest = typeof loaded === 'function' ? loaded : loaded.default;
const publicFile = (path) => new URL(`../public/${path}`, import.meta.url);

// Interfaccia mobile per i clienti: «App Cliente» installabile (PWA), senza app native.
test('il manifest dell’App Cliente è installabile e le icone esistono', () => {
  const app = manifest();
  assert.equal(app.display, 'standalone');
  assert.equal(app.start_url, '/');
  const sizes = app.icons.map((icon) => icon.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
  for (const icon of app.icons) assert.ok(existsSync(publicFile(icon.src.slice(1))), icon.src);
});

test('il service worker non salva né pagine né dati e ha la pagina «sei offline»', () => {
  const worker = readFileSync(publicFile('sw.js'), 'utf8');
  assert.match(worker, /event\.request\.mode !== 'navigate'/);
  assert.doesNotMatch(worker, /cache\.put|addAll/);
  assert.ok(existsSync(publicFile('offline.html')));
});
