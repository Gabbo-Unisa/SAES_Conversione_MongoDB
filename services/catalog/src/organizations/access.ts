import { ApiError, type UserIdentity } from '@eventflow/service-runtime';
import type { Prisma, OrganizationRole } from '../generated/client';

export async function requireMembership(
  tx: Prisma.TransactionClient,
  actor: UserIdentity,
  organizationId: string,
  roles?: OrganizationRole[],
) {
  const membership = await tx.membership.findUnique({
    where: { organizationId_userSubject: { organizationId, userSubject: actor.subject } },
  });
  // Un addetto disattivato (UC-STF-01, flusso 3b) non vede più nulla dell'organizzazione.
  if (!membership || !membership.active)
    throw new ApiError(404, 'NOT_FOUND', 'Organizzazione non trovata.');
  if (roles && !roles.includes(membership.role))
    throw new ApiError(403, 'FORBIDDEN', 'Non hai i permessi per questa azione.');
  return membership;
}

export async function lockOrganization(tx: Prisma.TransactionClient, organizationId: string) {
  await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId}::uuid FOR UPDATE`;
}
