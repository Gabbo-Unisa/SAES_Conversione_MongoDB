import { z } from 'zod';
import { ApiError, parseInput, type UserIdentity } from '@eventflow/service-runtime';

export const uuidInput = z.uuid().transform((value) => value.toLowerCase());

/** Un id (o una chiave di idempotenza) della richiesta, controllato e in minuscolo. */
export const uuidParam = (value: unknown) => parseInput(uuidInput, value);

/** Solo il gestore, e solo per il proprio organizzatore (isolamento dei tenant). */
export function requireManager(user: UserIdentity, organizerId: string) {
  if (!user.roles.includes('organizer'))
    throw new ApiError(403, 'FORBIDDEN', 'Serve l’account del gestore dell’organizzatore.');
  if (!user.organizerId || user.organizerId !== organizerId)
    throw new ApiError(404, 'NOT_FOUND', 'Vendita non trovata.');
}

/** Prenota solo chi ha un account cliente: gestori, staff e amministratori no. */
export function requireCustomer(user: UserIdentity) {
  if (!user.roles.includes('customer'))
    throw new ApiError(403, 'FORBIDDEN', 'Per prenotare serve un account cliente.');
}
