import { expect, test } from 'vitest';
import {
  organizerPageInputSchema,
  readableTextColor,
  ticketTemplateInputSchema,
} from '../src/index';

const page = {
  displayName: 'Teatro Verdi',
  description: 'Stagione 2035',
  primaryColor: '#112233',
  accentColor: '#FFAA00',
  contactEmail: 'info@verdi.test',
  contactPhone: '+39 089 123456',
  website: 'https://verdi.test',
  logoId: null,
  headerId: null,
};

test('la pagina accetta dati validi, scrive i colori in minuscolo e toglie i campi vuoti', () => {
  const parsed = organizerPageInputSchema.parse({ ...page, description: '  ', website: '' });
  expect(parsed.accentColor).toBe('#ffaa00');
  expect(parsed.description).toBeNull();
  expect(parsed.website).toBeNull();
});

test('la pagina rifiuta colori, indirizzi e campi non previsti', () => {
  for (const change of [
    { primaryColor: 'rosso' },
    { primaryColor: '#12345' },
    { website: 'http://verdi.test' },
    { website: 'https://utente:segreto@verdi.test' },
    { website: 'javascript:alert(1)' },
    { contactEmail: 'non-una-email' },
    { contactPhone: 'chiamami subito' },
    { logoId: 'non-un-uuid' },
    { extra: 1 },
  ])
    expect(organizerPageInputSchema.safeParse({ ...page, ...change }).success, String(change)).toBe(
      false,
    );
});

test('il modello dei biglietti ha logo, colore e un testo breve', () => {
  expect(
    ticketTemplateInputSchema.safeParse({ logoId: null, color: '#336644', text: null }).success,
  ).toBe(true);
  expect(
    ticketTemplateInputSchema.safeParse({ logoId: null, color: '#336644', text: 'x'.repeat(201) })
      .success,
  ).toBe(false);
  expect(
    ticketTemplateInputSchema.safeParse({ logoId: null, color: 'blu', text: null }).success,
  ).toBe(false);
});

test('il testo sulla fascia resta leggibile su qualunque colore', () => {
  expect(readableTextColor('#000000')).toBe('#ffffff');
  expect(readableTextColor('#ffffff')).toBe('#000000');
  expect(readableTextColor('#251a37')).toBe('#ffffff');
  expect(readableTextColor('#ffeb3b')).toBe('#000000');
  // Anche i colori «a metà» scelgono il lato col contrasto migliore (almeno 4,5 : 1 con uno dei due).
  for (const color of ['#808080', '#777777', '#ff0000', '#00aa00', '#0000ff', '#ff9f82']) {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      }) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const text = readableTextColor(color);
    const [a, b] = [lum(color), lum(text)].sort((x, y) => y - x) as [number, number];
    expect((a + 0.05) / (b + 0.05), color).toBeGreaterThanOrEqual(4.5);
  }
});
