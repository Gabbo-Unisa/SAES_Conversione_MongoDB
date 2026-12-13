import { z } from 'zod';
import { ApiError, parseInput, type UserIdentity } from '@eventflow/service-runtime';

export const uuidInput = z.uuid().transform((value) => value.toLowerCase());

/** Un id (o una chiave di idempotenza) della richiesta, controllato e in minuscolo. */
export const uuidParam = (value: unknown) => parseInput(uuidInput, value);

/** Prenota solo chi ha un account cliente: gestori, staff e amministratori no. */
export function requireCustomer(user: UserIdentity) {
  if (!user.roles.includes('customer'))
    throw new ApiError(403, 'FORBIDDEN', 'Per prenotare serve un account cliente.');
}
