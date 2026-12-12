import { ApiError, type UserIdentity } from '@eventflow/service-runtime';

/**
 * Gli ordini di un organizzatore li vede solo il suo gestore (UC-REP-01). Ruolo e organizzatore
 * sono scritti da Identity nel token, quindi Booking li controlla da solo, senza chiedere a Event.
 * Che l'evento sia di quell'organizzatore si controlla poi sui dati della vendita.
 */
export class RefundAccess {
  async check(identity: UserIdentity, organizationId: string) {
    if (identity.organizerId !== organizationId)
      throw new ApiError(404, 'NOT_FOUND', 'Evento non trovato.');
    if (!identity.roles.includes('organizer'))
      throw new ApiError(403, 'FORBIDDEN', 'Serve l’account del gestore dell’organizzatore.');
  }
}
