import { z } from 'zod';
import { ApiError, parseInput, type UserIdentity } from '@eventflow/service-runtime';

export const uuidInput = z.uuid().transform((value) => value.toLowerCase());

/** Un id (o una chiave di idempotenza) della richiesta, controllato e in minuscolo. */
export const uuidParam = (value: unknown) => parseInput(uuidInput, value);

/** Compra solo chi ha un account cliente: gestori, staff e amministratori no. */
export function requireCustomer(user: UserIdentity) {
  if (!user.roles.includes('customer'))
    throw new ApiError(403, 'FORBIDDEN', 'Per acquistare serve un account cliente.');
}

/**
 * Gli ordini di un organizzatore li vede solo il suo gestore (UC-REP-01): ruolo e organizzatore
 * sono scritti da Identity nel token. Per gli altri quegli ordini non esistono.
 */
export function requireManager(user: UserIdentity, organizerId: string) {
  if (user.organizerId !== organizerId) throw new ApiError(404, 'NOT_FOUND', 'Evento non trovato.');
  if (!user.roles.includes('organizer'))
    throw new ApiError(403, 'FORBIDDEN', 'Serve l’account del gestore dell’organizzatore.');
}

/** Solo l'amministratore della piattaforma (UC-ADM-03). */
export function requireAdmin(user: UserIdentity) {
  if (!user.roles.includes('admin'))
    throw new ApiError(403, 'FORBIDDEN', 'Serve un account amministratore.');
}
