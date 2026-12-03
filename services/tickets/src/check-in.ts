import { createHash } from 'node:crypto';
import { ApiError } from '@eventflow/service-runtime';
import {
  checkInResult,
  type AdmissionWindow,
  type CheckInInput,
  type CheckInResult,
} from '@eventflow/event-contracts';
import type { Database } from './database';
import type { Prisma } from './generated/client';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

type LockedTicket = {
  id: string;
  orderId: string;
  saleId: string;
  organizationId: string;
  usedAt: Date | null;
};

type AdmissionState = {
  ticket: LockedTicket | undefined;
  checkedAt: Date;
  refundState: string | undefined;
};

type AdmissionDecision =
  | { result: 'ADMITTED'; admittedAt: Date; ticketId: string }
  | { result: Exclude<CheckInResult, 'ADMITTED'>; admittedAt: Date | null };

async function lockAdmissionState(
  tx: Prisma.TransactionClient,
  credentialHash: string,
): Promise<AdmissionState> {
  const candidate = await tx.ticket.findUnique({
    where: { qrHash: credentialHash },
    select: { orderId: true },
  });
  if (candidate)
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${candidate.orderId}, 1))`;
  const [ticket] = await tx.$queryRaw<LockedTicket[]>`
    SELECT id, "orderId", "saleId", "organizationId", "usedAt" FROM "Ticket"
      WHERE "qrHash" = ${credentialHash} FOR UPDATE`;
  // Sample the decision time after the row lock so time spent waiting counts.
  const [clock] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
  if (!clock) throw new Error('Database clock unavailable');
  const gate = ticket
    ? await tx.refundGate.findUnique({ where: { orderId: ticket.orderId } })
    : null;
  return { ticket, checkedAt: clock.now, refundState: gate?.state };
}

function decideAdmission(
  { ticket, checkedAt, refundState }: AdmissionState,
  { organizationId, eventId }: CheckInInput,
  window: AdmissionWindow,
): AdmissionDecision {
  if (
    checkedAt < new Date(window.admissionStartsAt) ||
    checkedAt >= new Date(window.admissionEndsAt)
  )
    return { result: 'WINDOW_CLOSED', admittedAt: null };
  if (!ticket) return { result: 'INVALID_TICKET', admittedAt: null };
  if (ticket.saleId !== eventId || ticket.organizationId !== organizationId)
    return { result: 'WRONG_EVENT', admittedAt: null };
  if (refundState === 'REVOKED') return { result: 'REFUNDED', admittedAt: null };
  if (refundState === 'LOCKED') return { result: 'REFUND_PENDING', admittedAt: null };
  if (ticket.usedAt) return { result: 'ALREADY_USED', admittedAt: ticket.usedAt };
  return { result: 'ADMITTED', admittedAt: checkedAt, ticketId: ticket.id };
}

export class CheckInTicket {
  constructor(private readonly db: Database) {}

  async run(actorSubject: string, input: CheckInInput, window: AdmissionWindow) {
    const { requestId, organizationId, eventId } = input;
    const credentialHash = sha256(input.credential);
    const requestHash = sha256(
      JSON.stringify([actorSubject, organizationId, eventId, credentialHash]),
    );
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${requestId}, 2))`;
      const previous = await tx.checkIn.findUnique({ where: { requestId } });
      if (previous) {
        if (previous.requestHash !== requestHash)
          throw new ApiError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'La richiesta è già stata usata per un’altra verifica.',
          );
        return { result: checkInResult.parse(previous.result), admittedAt: previous.admittedAt };
      }

      const state = await lockAdmissionState(tx, credentialHash);
      const decision = decideAdmission(state, input, window);
      if (decision.result === 'ADMITTED') {
        await tx.ticket.update({
          where: { id: decision.ticketId, usedAt: null },
          data: { usedAt: decision.admittedAt },
        });
      }
      const { result, admittedAt } = decision;
      await tx.checkIn.create({
        data: {
          requestId,
          requestHash,
          actorSubject,
          organizationId,
          eventId,
          ticketId: state.ticket?.id ?? null,
          result,
          admittedAt,
          checkedAt: state.checkedAt,
        },
      });
      return { result, admittedAt };
    });
  }
}
