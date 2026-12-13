import { Body, Controller, Headers, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { reservationOutcomeInput, reservationPaymentInput } from '@eventflow/event-contracts';
import { parseInput, TokenVerifier } from '@eventflow/service-runtime';
import { uuidParam } from '../access';
import { ReservationLifecycle } from './lifecycle';

/**
 * «Stato prenotazione»: le chiamate sincrone di Order. Sono interne, l'API Gateway non le
 * inoltra, e servono il nome e il ruolo di Order nel token.
 */
@Controller('internal/reservations')
export class ReservationPaymentController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(ReservationLifecycle) private readonly lifecycle: ReservationLifecycle,
  ) {}

  @Post(':id/payment')
  @HttpCode(200)
  async start(
    @Headers('authorization') auth: string | undefined,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    await this.requireOrder(auth);
    const { orderId, buyerSubject, event } = parseInput(reservationPaymentInput, body);
    return this.lifecycle.startPayment(uuidParam(id), orderId, buyerSubject, event);
  }

  @Post(':id/payment-outcome')
  @HttpCode(200)
  async settle(
    @Headers('authorization') auth: string | undefined,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    await this.requireOrder(auth);
    return this.lifecycle.settlePayment(uuidParam(id), parseInput(reservationOutcomeInput, body));
  }

  private requireOrder(auth: string | undefined) {
    return this.verifier.service(auth, 'eventflow-orders', 'reservations-payment');
  }
}
