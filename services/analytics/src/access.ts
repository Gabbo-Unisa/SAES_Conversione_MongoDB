import { z } from 'zod';
import { ApiError, parseInput, type UserIdentity } from '@eventflow/service-runtime';

const uuid = z.uuid().transform((value) => value.toLowerCase());

/** Un id nell'indirizzo della richiesta, controllato e in minuscolo. */
export const uuidParam = (value: string) => parseInput(uuid, value);

/**
 * Solo il gestore, e solo per il proprio organizzatore (isolamento dei tenant): ruolo e
 * organizzatore sono scritti da Identity nel token. Per gli altri la risposta è «non trovato».
 */
export function requireManager(identity: UserIdentity, organizerId: string) {
  if (identity.organizerId !== organizerId)
    throw new ApiError(404, 'NOT_FOUND', 'Organizzatore non trovato.');
  if (!identity.roles.includes('organizer'))
    throw new ApiError(403, 'FORBIDDEN', 'Serve l’account del gestore dell’organizzatore.');
}

/** Solo l'amministratore della piattaforma (UC-REP-03, UC-REP-04, UC-ADM-04). */
export function requireAdmin(identity: UserIdentity) {
  if (!identity.roles.includes('admin'))
    throw new ApiError(403, 'FORBIDDEN', 'Serve un account amministratore.');
}
