import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  bestEffortEventTypes,
  commerceRoutes,
  realtimeEventTypes,
  realtimeInvalidation,
  realtimeHintSchema,
  realtimeScopeOf,
} from '../src/index';

describe('realtime invalidation', () => {
  it('carries only an authorized scope and opaque identifiers', () => {
    const id = randomUUID();
    const event = realtimeInvalidation('tickets', id);
    expect(event.aggregateId).toBe(id);
    expect(event.data).toEqual({ scope: 'order', id });
    expect(
      realtimeHintSchema.safeParse({ ...event.data, buyerSubject: 'private', qr: 'secret' })
        .success,
    ).toBe(false);
    // Ogni servizio avvisa solo dei suoi dati: Reservation dei posti, gli altri degli ordini.
    expect(realtimeInvalidation('reservations', id).data).toEqual({ scope: 'sale', id });
    expect(realtimeInvalidation('payments', id).data).toEqual({ scope: 'order', id });
    expect(realtimeScopeOf('events')).toBeNull();
    expect(realtimeHintSchema.safeParse({ scope: 'organizer-orders', id }).success).toBe(false);
  });
  it('isolates delivery from existing domain consumers', () => {
    // Nessuna coda durevole per il tempo reale: ogni copia del BFF ha la sua coda temporanea.
    expect(Object.keys(commerceRoutes)).not.toContain('realtime');
    expect(realtimeEventTypes).toContain('RealtimeInvalidated.v1');
    for (const types of Object.values(commerceRoutes))
      expect(types).not.toContain('RealtimeInvalidated.v1');
  });
  it('only pure browser hints may be published without a destination queue', () => {
    expect(bestEffortEventTypes).toEqual(['RealtimeInvalidated.v1']);
    // Gli altri eventi del tempo reale hanno sempre anche una coda durevole di un servizio.
    const durable = new Set(Object.values(commerceRoutes).flat());
    for (const type of realtimeEventTypes)
      if (!bestEffortEventTypes.includes(type)) expect(durable.has(type)).toBe(true);
  });
});
