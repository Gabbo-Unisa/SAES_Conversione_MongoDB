import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { ApiError, parseInput, TokenVerifier } from '@eventflow/service-runtime';
import { ProcessAttempt } from './attempts/process';
import { ReadPayment } from './attempts/read';
import { StartPayment } from './attempts/start';
import { FakePaymentProvider } from './providers/fake';
import { PaymentProviders } from './providers/registry';

const orderIdOf = (value: string) => parseInput(z.uuid(), value).toLowerCase();

/** Il pagamento di un ordine, per il cliente che l'ha fatto. */
@Controller('api/v1/orders/:id')
export class PaymentController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(ReadPayment) private readonly payments: ReadPayment,
    @Inject(ProcessAttempt) private readonly attempts: ProcessAttempt,
    @Inject(PaymentProviders) private readonly providers: PaymentProviders,
  ) {}

  @Get('payment-status')
  async status(@Headers('authorization') auth: string | undefined, @Param('id') id: string) {
    const { subject } = await this.verifier.user(auth);
    return this.payments.run(orderIdOf(id), subject);
  }

  /** Solo con il pagamento simulato: chi prova il sito sceglie come va a finire. */
  @Post('payment-attempt/fake-confirm')
  @HttpCode(202)
  async simulate(
    @Headers('authorization') auth: string | undefined,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { subject } = await this.verifier.user(auth);
    const { outcome } = parseInput(
      z.strictObject({ outcome: z.enum(['success', 'decline', 'processing']) }),
      body,
    );
    const attempt = await this.payments.owned(orderIdOf(id), subject);
    const provider = this.providers.of('fake');
    if (attempt.provider !== 'fake' || !(provider instanceof FakePaymentProvider))
      throw new ApiError(404, 'NOT_FOUND', 'Percorso non trovato.');
    if (
      !attempt.providerPaymentId ||
      !['DA_PAGARE', 'IN_ELABORAZIONE'].includes(attempt.state) ||
      attempt.closeRequested ||
      attempt.deadline <= new Date()
    )
      throw new ApiError(
        409,
        'PAYMENT_NOT_PAYABLE',
        'Al momento il pagamento non si può eseguire.',
      );
    await provider.confirm(attempt.providerPaymentId, outcome);
    await this.attempts.wake(attempt._id);
    return { accepted: true };
  }
}

/** I metodi di pagamento tra cui il cliente sceglie prima di pagare (UC-ACQ-03, passo 2). */
@Controller('api/v1/payment-methods')
export class PaymentMethodsController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(PaymentProviders) private readonly providers: PaymentProviders,
  ) {}

  @Get()
  async list(@Headers('authorization') auth: string | undefined) {
    await this.verifier.user(auth);
    return { methods: this.providers.names(), preferred: this.providers.preferred };
  }
}

/** Chiamata interna di Order: l'API Gateway non la inoltra ai client. */
@Controller('internal/payment-attempts')
export class StartPaymentController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(StartPayment) private readonly start: StartPayment,
  ) {}

  @Post()
  @HttpCode(200)
  async create(@Headers('authorization') auth: string | undefined, @Body() body: unknown) {
    await this.verifier.service(auth, 'eventflow-orders', 'payments-start');
    return this.start.run(body);
  }
}
