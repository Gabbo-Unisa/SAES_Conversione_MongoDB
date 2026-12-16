import { z } from 'zod';

export const eventEnvelopeSchema = z.strictObject({
  eventId: z.uuid(),
  // Nomi di EventFlow (vendita.attivata) o chiavi italiane del gruppo (organizzatore.registrato).
  eventType: z.string().regex(/^(?:[A-Z][A-Za-z]+\.v1|[a-z]+\.[a-z]+(?:-[a-z]+)*)$/),
  schemaVersion: z.literal(1),
  aggregateId: z.uuid(),
  aggregateVersion: z.number().int().positive(),
  occurredAt: z.iso.datetime(),
  correlationId: z.uuid(),
  causationId: z.uuid().optional(),
  traceparent: z
    .string()
    .regex(/^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$/)
    .optional(),
  producer: z.enum([
    'events',
    'reservations',
    'orders',
    'payments',
    'tickets',
    'identity',
    'notification',
  ]),
  data: z.record(z.string(), z.json()),
});

export type EventEnvelope = z.infer<typeof eventEnvelopeSchema>;
export * from './sales.js';
export * from './event-content.js';
export * from './purchase.js';
export * from './seat-states.js';
export * from './reservations.js';
export * from './orders.js';
export * from './tickets.js';
export * from './payments.js';
export * from './check-in.js';
export * from './statistics.js';
export * from './reviews.js';
export * from './realtime.js';
export * from './search.js';
export * from './seat-map.js';
export * from './cover.js';
export * from './identity.js';
export * from './events.js';
export * from './notifications.js';
export * from './organizer-page.js';
