import { createHash } from 'node:crypto';

/** Impronta dello stato di un'operazione: cambia quando cambia uno dei valori. */
export function operationVersion(
  ...values: (string | number | boolean | Date | null | undefined)[]
) {
  return createHash('sha256')
    .update(JSON.stringify(values.map((value) => value ?? null)))
    .digest('hex');
}
