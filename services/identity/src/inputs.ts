import { z } from 'zod';

/** Spazi tolti ai lati e spazi doppi ridotti a uno. */
const tidy = (value: string) => value.trim().replace(/\s+/g, ' ');

export const personName = z
  .string()
  .transform(tidy)
  .pipe(z.string().min(1, 'Campo obbligatorio.').max(100, 'Al massimo 100 caratteri.'));

export const emailAddress = z
  .string()
  .transform((value) => value.trim().toLowerCase())
  .pipe(z.email('Indirizzo email non valido.').max(254, 'Al massimo 254 caratteri.'));

export const organizerName = z
  .string()
  .transform(tidy)
  .pipe(z.string().min(2, 'Almeno 2 caratteri.').max(100, 'Al massimo 100 caratteri.'));

export const accountIdParam = z.string().regex(/^[0-9a-f]{24}$/, 'Identificativo non valido.');
