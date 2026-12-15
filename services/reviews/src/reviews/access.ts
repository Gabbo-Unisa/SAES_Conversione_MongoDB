import { z } from 'zod';
import { parseInput } from '@eventflow/service-runtime';

const uuid = z.uuid().transform((value) => value.toLowerCase());

/** Un id nell'indirizzo della richiesta, controllato e in minuscolo. */
export const uuidParam = (value: string) => parseInput(uuid, value);
