import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { ApiError, TokenVerifier, type UserIdentity } from '@eventflow/service-runtime';
import { ROLES } from './auth';

export interface ActorRequest extends Request {
  actor: UserIdentity;
}

async function actorOf(context: ExecutionContext, verifier: TokenVerifier) {
  const request = context.switchToHttp().getRequest<ActorRequest>();
  request.actor = await verifier.user(request.header('authorization'));
  return request.actor;
}

/** Solo l'amministratore della piattaforma (UC-ADM-01). */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@Inject(TokenVerifier) private readonly verifier: TokenVerifier) {}
  async canActivate(context: ExecutionContext) {
    const actor = await actorOf(context, this.verifier);
    if (!actor.roles.includes(ROLES.admin))
      throw new ApiError(403, 'FORBIDDEN', 'Serve un account amministratore.');
    return true;
  }
}

/** Solo il gestore, e solo per il proprio organizzatore (UC-STF-01, isolamento dei tenant). */
@Injectable()
export class ManagerGuard implements CanActivate {
  constructor(@Inject(TokenVerifier) private readonly verifier: TokenVerifier) {}
  async canActivate(context: ExecutionContext) {
    const actor = await actorOf(context, this.verifier);
    if (!actor.roles.includes(ROLES.organizer) || !actor.organizerId)
      throw new ApiError(403, 'FORBIDDEN', 'Serve l’account del gestore dell’organizzatore.');
    return true;
  }
}
