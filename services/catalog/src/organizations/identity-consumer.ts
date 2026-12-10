import {
  IDENTITY_EVENTS,
  organizerRegisteredSchema,
  organizerUpdatedSchema,
  staffMemberSchema,
  type EventEnvelope,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import type { z } from 'zod';
import type { Prisma } from '../generated/client';
import { Database } from '../database';
import { lockOrganization } from './access';

/** Chi compare nel registro delle attività per le modifiche arrivate da Identity. */
export const IDENTITY_ACTOR = 'identity';

function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) throw new PermanentMessageError('Invalid identity message');
  return result.data;
}

/**
 * Organizzatori e addetti arrivano da Identity (UC-ADM-01, UC-STF-01): il catalogo ne tiene una
 * copia per sapere chi può gestire o controllare quali eventi. Ogni messaggio si applica una sola
 * volta (tabella Inbox), e un messaggio più vecchio di quello già applicato si ignora (versione).
 *
 * Se un messaggio arriva prima di quello che crea l'organizzatore, l'errore non è definitivo:
 * RabbitMQ lo riprova dopo qualche secondo, quando l'organizzatore c'è.
 */
export class IdentityConsumer {
  constructor(private readonly db: Database) {}

  async handle(event: EventEnvelope) {
    if (event.producer !== 'identity') throw new PermanentMessageError('Unexpected producer');
    switch (event.eventType) {
      case IDENTITY_EVENTS.organizerRegistered:
        return this.once(event, (tx) =>
          this.registered(tx, event, parse(organizerRegisteredSchema, event.data)),
        );
      case IDENTITY_EVENTS.organizerUpdated:
        return this.once(event, (tx) =>
          this.updated(tx, event, parse(organizerUpdatedSchema, event.data)),
        );
      case IDENTITY_EVENTS.staffCreated:
      case IDENTITY_EVENTS.staffUpdated:
      case IDENTITY_EVENTS.staffDeactivated:
      case IDENTITY_EVENTS.staffReactivated:
        return this.once(event, (tx) =>
          this.staff(tx, event, parse(staffMemberSchema, event.data)),
        );
      default:
        throw new PermanentMessageError('Unknown identity message');
    }
  }

  private once(event: EventEnvelope, apply: (tx: Prisma.TransactionClient) => Promise<void>) {
    return this.db.$transaction(async (tx) => {
      if (await tx.inbox.findUnique({ where: { eventId: event.eventId } })) return;
      await apply(tx);
      await tx.inbox.create({ data: { eventId: event.eventId } });
    });
  }

  private async registered(
    tx: Prisma.TransactionClient,
    event: EventEnvelope,
    data: z.infer<typeof organizerRegisteredSchema>,
  ) {
    if (event.aggregateId !== data.organizerId)
      throw new PermanentMessageError('Organizer mismatch');
    if (await tx.organization.findUnique({ where: { id: data.organizerId } })) return;
    await tx.organization.create({
      data: {
        id: data.organizerId,
        name: data.name,
        createdBy: IDENTITY_ACTOR,
        version: event.aggregateVersion,
        memberships: {
          create: {
            userSubject: data.manager.userId,
            email: data.manager.email,
            givenName: data.manager.givenName,
            familyName: data.manager.familyName,
            role: 'OWNER',
          },
        },
      },
    });
    await this.audit(tx, data.organizerId, 'organization.created', data.organizerId, {});
  }

  private async updated(
    tx: Prisma.TransactionClient,
    event: EventEnvelope,
    data: z.infer<typeof organizerUpdatedSchema>,
  ) {
    const organization = await this.lockedOrganization(tx, data.organizerId);
    if (organization.version >= event.aggregateVersion) return;
    await tx.organization.update({
      where: { id: data.organizerId },
      data: { name: data.name, version: event.aggregateVersion },
    });
    if (organization.name !== data.name)
      await this.audit(tx, data.organizerId, 'organization.renamed', data.organizerId, {});
  }

  private async staff(
    tx: Prisma.TransactionClient,
    event: EventEnvelope,
    data: z.infer<typeof staffMemberSchema>,
  ) {
    const organizationId = data.organizerId;
    await this.lockedOrganization(tx, organizationId);
    const key = { organizationId, userSubject: data.userId };
    const current = await tx.membership.findUnique({ where: { organizationId_userSubject: key } });
    if (current && current.version >= event.aggregateVersion) return;
    const fields = {
      email: data.email,
      givenName: data.givenName,
      familyName: data.familyName,
      staffCode: data.staffCode,
      active: data.active,
      version: event.aggregateVersion,
    };
    await tx.membership.upsert({
      where: { organizationId_userSubject: key },
      create: { ...key, ...fields, role: 'STAFF' },
      update: fields,
    });
    // UC-STF-01, flusso 3b: l'addetto disattivato esce dalle assegnazioni agli eventi non ancora
    // conclusi. Quelle degli eventi conclusi restano, come gli ingressi che ha registrato.
    if (!data.active)
      await tx.$executeRaw`
        DELETE FROM "StaffAssignment" AS assignment
        USING "EventDraft" AS event
        WHERE assignment."organizationId" = ${organizationId}::uuid
          AND assignment."userSubject" = ${data.userId}
          AND event."id" = assignment."eventId"
          AND (event."configuration" IS NULL
            OR (event."configuration"->>'endsAt')::timestamptz > now())`;
    const action = {
      [IDENTITY_EVENTS.staffCreated]: 'staff.created',
      [IDENTITY_EVENTS.staffUpdated]: 'staff.updated',
      [IDENTITY_EVENTS.staffDeactivated]: 'staff.deactivated',
      [IDENTITY_EVENTS.staffReactivated]: 'staff.reactivated',
    }[event.eventType];
    if (action) await this.audit(tx, organizationId, action, data.userId, {});
  }

  private async lockedOrganization(tx: Prisma.TransactionClient, id: string) {
    await lockOrganization(tx, id);
    const organization = await tx.organization.findUnique({ where: { id } });
    // Il messaggio che crea l'organizzatore non è ancora arrivato: si riprova più tardi.
    if (!organization) throw new Error('Organizzatore non ancora ricevuto da Identity');
    return organization;
  }

  private audit(
    tx: Prisma.TransactionClient,
    organizationId: string,
    action: string,
    targetId: string,
    details: Prisma.InputJsonObject,
  ) {
    return tx.auditEntry.create({
      data: { organizationId, actorSubject: IDENTITY_ACTOR, action, targetId, details },
    });
  }
}
