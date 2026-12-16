import { z } from 'zod';

/**
 * Pagina pubblica dell'organizzatore e modello dei biglietti (UC-EVT-06, UC-CAT-01 6d). Regole
 * condivise da servizio, pagine del gestore e sito dei clienti: sono tutte pure, senza dipendenze
 * dal server, così valgono anche nel browser.
 */
export const MAX_PAGE_DISPLAY_NAME_LENGTH = 100;
export const MAX_PAGE_DESCRIPTION_LENGTH = 2000;
export const MAX_PAGE_PHONE_LENGTH = 30;
export const MAX_PAGE_WEBSITE_LENGTH = 200;
export const MAX_TICKET_TEXT_LENGTH = 200;
/** Come per le locandine: JPEG, PNG o WebP, al massimo 5 MiB (vedi cover.ts). */
export const ORGANIZER_IMAGE_KINDS = ['LOGO', 'HEADER', 'TICKET_LOGO'] as const;
export type OrganizerImageKind = (typeof ORGANIZER_IMAGE_KINDS)[number];
/** Colori di partenza: quelli del sito. */
export const DEFAULT_PAGE_PRIMARY_COLOR = '#251a37';
export const DEFAULT_PAGE_ACCENT_COLOR = '#ff9f82';
export const DEFAULT_TICKET_COLOR = '#251a37';

/** Un colore #rrggbb, scritto sempre in minuscolo. */
export const colorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Scrivi il colore come #rrggbb.')
  .transform((value) => value.toLowerCase());

/** La luminanza relativa di un colore #rrggbb (WCAG 2.x), da 0 (nero) a 1 (bianco). */
export function luminance(color: string) {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = parseInt(color.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/**
 * Il colore del testo (bianco o nero) che si legge meglio su uno sfondo. Così scritte e
 * numeri restano leggibili qualunque colore scelga l'organizzatore.
 */
export function readableTextColor(background: string) {
  const light = (1 + 0.05) / (luminance(background) + 0.05);
  const dark = (luminance(background) + 0.05) / (luminance('#000000') + 0.05);
  return light >= dark ? '#ffffff' : '#000000';
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable();

/** Solo indirizzi https: l'indirizzo è un collegamento che i clienti aprono. */
const websiteSchema = optionalText(MAX_PAGE_WEBSITE_LENGTH).refine(
  (value) => {
    if (value === null) return true;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password;
    } catch {
      return false;
    }
  },
  { message: 'Scrivi un indirizzo che inizia con https://.' },
);

const imageId = z.uuid().nullable();

/** Le impostazioni della pagina pubblica (UC-EVT-06, passo 3). */
export const organizerPageInputSchema = z.strictObject({
  displayName: optionalText(MAX_PAGE_DISPLAY_NAME_LENGTH),
  description: optionalText(MAX_PAGE_DESCRIPTION_LENGTH),
  primaryColor: colorSchema,
  accentColor: colorSchema,
  contactEmail: optionalText(200).refine(
    (value) => value === null || z.email().safeParse(value).success,
    {
      message: 'Scrivi un indirizzo email valido.',
    },
  ),
  contactPhone: optionalText(MAX_PAGE_PHONE_LENGTH).refine(
    (value) => value === null || /^[0-9+()\-. ]{5,30}$/.test(value),
    { message: 'Il telefono può avere cifre, spazi e i simboli + ( ) - .' },
  ),
  website: websiteSchema,
  logoId: imageId,
  headerId: imageId,
});
export type OrganizerPageInput = z.infer<typeof organizerPageInputSchema>;

/** Il modello dei biglietti (UC-EVT-06, flusso 1a): logo, colore e testo aggiuntivo. */
export const ticketTemplateInputSchema = z.strictObject({
  logoId: imageId,
  color: colorSchema,
  text: optionalText(MAX_TICKET_TEXT_LENGTH),
});
export type TicketTemplateInput = z.infer<typeof ticketTemplateInputSchema>;
