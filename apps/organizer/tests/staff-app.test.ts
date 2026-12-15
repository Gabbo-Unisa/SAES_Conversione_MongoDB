import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';

const root = resolve(import.meta.dirname, '..');
const manifest = JSON.parse(readFileSync(resolve(root, 'public/staff.webmanifest'), 'utf8'));

// Interfaccia mobile per lo staff: «App Staff» installabile (PWA), con ingresso proprio.
test('il manifest dell’App Staff è installabile e resta nel suo ingresso', () => {
  expect(manifest.display).toBe('standalone');
  expect(manifest.start_url).toBe('/organizer/staff');
  expect(manifest.start_url.startsWith(manifest.scope)).toBe(true);
  const sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes);
  expect(sizes).toContain('192x192');
  expect(sizes).toContain('512x512');
  for (const icon of manifest.icons as { src: string }[])
    expect(existsSync(resolve(root, 'public', icon.src.replace('/organizer/', '')))).toBe(true);
});

test('l’ingresso dello staff collega il manifest, l’icona per iPhone e il suo codice', () => {
  const page = readFileSync(resolve(root, 'staff.html'), 'utf8');
  expect(page).toContain('href="/organizer/staff.webmanifest"');
  expect(page).toContain('rel="apple-touch-icon"');
  expect(page).toContain('src="/src/staff-main.tsx"');
});

test('il service worker non salva dati: risponde solo alle aperture di pagina', () => {
  const worker = readFileSync(resolve(root, 'public/sw.js'), 'utf8');
  expect(worker).toContain("event.request.mode !== 'navigate'");
  expect(worker).not.toMatch(/cache\.put|addAll/);
});
