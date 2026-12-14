import { Body, Controller, Get, Headers, Inject, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { parseInput, TokenVerifier } from '@eventflow/service-runtime';
import { requireCustomer, requireManager, uuidInput, uuidParam } from './access';
import { StartPurchase } from './purchase/start';
import { OrderReader } from './reading/reader';
import { orderView } from './reading/views';

const page = z.coerce.number().int().min(1).max(10_000).default(1);
const search = z.string().trim().max(200).default('');

/** Gli ordini del cliente: ognuno vede solo i propri. */
@Controller('api/v1/orders')
export class OrderController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(StartPurchase) private readonly purchase: StartPurchase,
    @Inject(OrderReader) private readonly reader: OrderReader,
  ) {}

  /** «Vai al pagamento»: crea l'ordine di una prenotazione e apre il pagamento. */
  @Post()
  async start(
    @Headers('authorization') auth: string | undefined,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: unknown,
  ) {
    const user = await this.verifier.user(auth);
    requireCustomer(user);
    return orderView(await this.purchase.run(user, key, body), new Date());
  }

  @Get()
  async list(@Headers('authorization') auth: string | undefined, @Query() query: unknown) {
    const { subject } = await this.verifier.user(auth);
    const input = parseInput(z.strictObject({ page, eventId: uuidInput.optional() }), query);
    return this.reader.list(subject, input.page, input.eventId);
  }

  @Get(':id')
  async read(@Headers('authorization') auth: string | undefined, @Param('id') id: string) {
    const { subject } = await this.verifier.user(auth);
    return this.reader.read(subject, uuidParam(id));
  }
}

/** Gli ordini di un evento, per il gestore del suo organizzatore (UC-REP-01). */
@Controller('api/v1/organizations/:organizationId/events/:eventId/orders')
export class OrganizerOrdersController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(OrderReader) private readonly reader: OrderReader,
  ) {}

  @Get()
  async list(
    @Headers('authorization') auth: string | undefined,
    @Param('organizationId') organization: string,
    @Param('eventId') event: string,
    @Query() query: unknown,
  ) {
    const organizerId = uuidParam(organization);
    requireManager(await this.verifier.user(auth), organizerId);
    const input = parseInput(z.strictObject({ page, q: search }), query);
    return this.reader.forOrganizer(organizerId, uuidParam(event), input.page, input.q);
  }
}

/** Chiamate interne: l'API Gateway non le inoltra ai client. */
@Controller('internal')
export class InternalOrdersController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(OrderReader) private readonly reader: OrderReader,
  ) {}

  /** Notification chiede a chi mandare la conferma d'acquisto. */
  @Get('orders/:id/delivery-context')
  async delivery(@Headers('authorization') auth: string | undefined, @Param('id') id: string) {
    await this.verifier.service(auth, 'eventflow-notification', 'orders-delivery');
    return this.reader.deliveryContext(uuidParam(id));
  }

  /** L'API Gateway chiede se il gestore può seguire dal vivo gli ordini di un evento. */
  @Get('organizations/:organizationId/events/:eventId/order-updates-access')
  async updates(
    @Headers('authorization') auth: string | undefined,
    @Param('organizationId') organization: string,
    @Param('eventId') event: string,
  ) {
    requireManager(await this.verifier.user(auth), uuidParam(organization));
    uuidParam(event);
    return { allowed: true };
  }
}
