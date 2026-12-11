import { z } from 'zod';
import { ApiError, parseInput, type UserIdentity } from '@eventflow/service-runtime';
import type { StaffActor } from './check-in';

const uuid = z.uuid().transform((value) => value.toLowerCase());
/** Id degli account di Identity, come nei messaggi addetto.* */
const accountId = z.string().regex(/^[\w:-]{1,128}$/);

export const uuidParam = (value: string) => parseInput(uuid, value);
export const accountParam = (value: string) => parseInput(accountId, value);

/** Solo un addetto agli ingressi (ruolo staff, con organizzatore e codice nel token). */
export function staffActor(identity: UserIdentity): StaffActor {
  if (!identity.roles.includes('staff') || !identity.organizerId || !identity.staffCode)
    throw new ApiError(403, 'FORBIDDEN', 'Serve l’account di un addetto agli ingressi.');
  return { userId: identity.subject, organizerId: identity.organizerId };
}

/** Solo il gestore, e solo per il proprio organizzatore (isolamento dei tenant). */
export function requireManager(identity: UserIdentity, organizerId: string) {
  if (!identity.roles.includes('organizer') || !identity.organizerId)
    throw new ApiError(403, 'FORBIDDEN', 'Serve l’account del gestore dell’organizzatore.');
  if (identity.organizerId !== organizerId)
    throw new ApiError(403, 'FORBIDDEN', 'Puoi gestire solo lo staff del tuo organizzatore.');
}
