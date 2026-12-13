import { Inject, Module, type DynamicModule } from '@nestjs/common';
import { MONGO_CLIENT, MONGO_DATABASE, MongoModule, pingMongo } from '@eventflow/mongo';
import { HealthModule, probeIdentity, Readiness, TokenVerifier } from '@eventflow/service-runtime';
import type { Db, MongoClient } from 'mongodb';
import { ProcessAttempt } from './attempts/process';
import { ReadPayment } from './attempts/read';
import { StartPayment } from './attempts/start';
import type { PaymentsConfig } from './config';
import { PaymentController, StartPaymentController } from './controller';
import { PaymentMessages } from './messages';
import { FakePaymentProvider } from './providers/fake';
import type { PaymentProvider } from './providers/provider';
import { StripePaymentProvider } from './providers/stripe';
import { WebhookController } from './webhooks/controller';
import { ProcessWebhooks } from './webhooks/process';
import { ReceiveWebhook } from './webhooks/receive';
import { paymentsBrokerReadiness, paymentsWorkerProviders } from './worker-providers';

/**
 * Servizio Payment (passo 4c, su MongoDB): pagamento simulato e Stripe in modalità test. Verifica
 * l'esito presso il provider e lo comunica a Order.
 */
@Module({})
export class AppModule {
  static configure(config: PaymentsConfig): DynamicModule {
    class PaymentsReadiness {
      constructor(@Inject(Readiness) readiness: Readiness, @Inject(MONGO_DATABASE) db: Db) {
        readiness.register('mongodb', () => pingMongo(db));
        readiness.register('identity', () => probeIdentity(config.IDENTITY_ISSUER));
      }
    }
    return {
      module: AppModule,
      imports: [
        HealthModule.forService('payments'),
        MongoModule.forService({ url: config.PAYMENTS_MONGODB_URL, appName: 'payments' }),
      ],
      controllers:
        config.EVENTFLOW_WORKLOAD === 'worker'
          ? []
          : [PaymentController, StartPaymentController, WebhookController],
      providers: [
        PaymentsReadiness,
        {
          provide: TokenVerifier,
          useFactory: () => new TokenVerifier(config.IDENTITY_ISSUER, 'eventflow-payments'),
        },
        {
          provide: 'PAYMENT_PROVIDER',
          inject: [MONGO_DATABASE],
          useFactory: (db: Db): PaymentProvider =>
            config.PAYMENT_PROVIDER === 'stripe'
              ? new StripePaymentProvider(config.STRIPE_SECRET_KEY!, config.STRIPE_WEBHOOK_SECRET!)
              : new FakePaymentProvider(db),
        },
        {
          provide: StartPayment,
          inject: [MONGO_DATABASE, MONGO_CLIENT, 'PAYMENT_PROVIDER'],
          useFactory: (db: Db, client: MongoClient, provider: PaymentProvider) =>
            new StartPayment(db, client, provider),
        },
        {
          provide: ProcessAttempt,
          inject: [MONGO_DATABASE, MONGO_CLIENT, 'PAYMENT_PROVIDER'],
          useFactory: (db: Db, client: MongoClient, provider: PaymentProvider) =>
            new ProcessAttempt(db, client, provider),
        },
        {
          provide: ReadPayment,
          inject: [MONGO_DATABASE, 'PAYMENT_PROVIDER', ProcessAttempt],
          useFactory: (db: Db, provider: PaymentProvider, attempts: ProcessAttempt) =>
            new ReadPayment(db, provider, attempts, config.STRIPE_PUBLISHABLE_KEY),
        },
        {
          provide: PaymentMessages,
          inject: [MONGO_DATABASE, MONGO_CLIENT],
          useFactory: (db: Db, client: MongoClient) => new PaymentMessages(db, client),
        },
        {
          provide: ReceiveWebhook,
          inject: [MONGO_DATABASE, 'PAYMENT_PROVIDER'],
          useFactory: (db: Db, provider: PaymentProvider) => new ReceiveWebhook(db, provider),
        },
        {
          provide: ProcessWebhooks,
          inject: [MONGO_DATABASE, 'PAYMENT_PROVIDER', ProcessAttempt],
          useFactory: (db: Db, provider: PaymentProvider, attempts: ProcessAttempt) =>
            new ProcessWebhooks(db, provider, attempts),
        },
        ...(config.EVENTFLOW_WORKLOAD !== 'http' ? paymentsWorkerProviders(config) : []),
        ...(config.EVENTFLOW_WORKLOAD === 'worker' ? [paymentsBrokerReadiness] : []),
      ],
    };
  }
}
