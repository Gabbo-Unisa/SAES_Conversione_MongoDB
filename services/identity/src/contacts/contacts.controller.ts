import { Body, Controller, Headers, HttpCode, Inject, Post } from '@nestjs/common';
import { ObjectId, type Db } from 'mongodb';
import { userContactsInput } from '@eventflow/event-contracts';
import { MONGO_DATABASE } from '@eventflow/mongo';
import { parseInput, TokenVerifier } from '@eventflow/service-runtime';

/** Gli id degli account di Identity sono ObjectId di MongoDB, in esadecimale. */
const ACCOUNT_ID = /^[0-9a-f]{24}$/;

/**
 * Chiamata interna di Notification: le email di un gruppo di clienti, per gli avvisi di variazione
 * (UC-EVT-02). L'API Gateway non inoltra gli indirizzi /internal.
 */
@Controller('internal/users')
export class UserContactsController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(MONGO_DATABASE) private readonly db: Db,
  ) {}

  @Post('contacts')
  @HttpCode(200)
  async contacts(@Headers('authorization') auth: string | undefined, @Body() body: unknown) {
    await this.verifier.service(auth, 'eventflow-notification', 'users-contacts');
    const { subjects } = parseInput(userContactsInput, body);
    const ids = subjects.filter((id) => ACCOUNT_ID.test(id)).map((id) => new ObjectId(id));
    const users = await this.db
      .collection<{ email?: unknown }>('user')
      .find({ _id: { $in: ids } }, { projection: { email: 1 } })
      .toArray();
    return {
      contacts: users.flatMap(({ _id, email }) =>
        typeof email === 'string' && email ? [{ subject: _id.toHexString(), email }] : [],
      ),
    };
  }
}
