import { Inject, Module, type DynamicModule } from '@nestjs/common';
import { MONGO_CLIENT, MONGO_DATABASE, MongoModule, pingMongo } from '@eventflow/mongo';
import { HealthModule, probeIdentity, Readiness, TokenVerifier } from '@eventflow/service-runtime';
import type { Db, MongoClient } from 'mongodb';
import { ProcessAttempt } from './attempts/process';
import { ReadPayment } from './attempts/read';
import { StartPayment } from './attempts/start';
import type { PaymentsConfig } from './config';
import { PaymentController, PaymentMethodsController, StartPaymentController } from './controller';
import { PaymentMessages } from './messages';
import { FakePaymentProvider } from './providers/fake';
import type { PaymentProvider } from './providers/provider';
import { PaymentProviders } from './providers/registry';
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
          : [
              PaymentController,
              PaymentMethodsController,
              StartPaymentController,
              WebhookController,
            ],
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
          // I metodi disponibili: il simulato c'è sempre, Stripe solo con le sue chiavi di prova.
          // PAYMENT_PROVIDER dice quale proporre per primo.
          provide: PaymentProviders,
          inject: [MONGO_DATABASE, 'PAYMENT_PROVIDER'],
          useFactory: (db: Db, preferred: PaymentProvider) => {
            const byName = new Map<PaymentProvider['name'], PaymentProvider>([
              [preferred.name, preferred],
            ]);
            if (!byName.has('fake')) byName.set('fake', new FakePaymentProvider(db));
            if (
              !byName.has('stripe') &&
              config.STRIPE_SECRET_KEY &&
              config.STRIPE_PUBLISHABLE_KEY &&
              config.STRIPE_WEBHOOK_SECRET
            )
              byName.set(
                'stripe',
                new StripePaymentProvider(config.STRIPE_SECRET_KEY, config.STRIPE_WEBHOOK_SECRET),
              );
            return new PaymentProviders(byName, preferred.name);
          },
        },
        {
          provide: StartPayment,
          inject: [MONGO_DATABASE, MONGO_CLIENT, PaymentProviders],
          useFactory: (db: Db, client: MongoClient, providers: PaymentProviders) =>
            new StartPayment(db, client, providers),
        },
        {
          provide: ProcessAttempt,
          inject: [MONGO_DATABASE, MONGO_CLIENT, PaymentProviders],
          useFactory: (db: Db, client: MongoClient, providers: PaymentProviders) =>
            new ProcessAttempt(db, client, providers),
        },
        {
          provide: ReadPayment,
          inject: [MONGO_DATABASE, PaymentProviders, ProcessAttempt],
          useFactory: (db: Db, providers: PaymentProviders, attempts: ProcessAttempt) =>
            new ReadPayment(db, providers, attempts, config.STRIPE_PUBLISHABLE_KEY),
        },
        {
          provide: PaymentMessages,
          inject: [MONGO_DATABASE, MONGO_CLIENT],
          useFactory: (db: Db, client: MongoClient) => new PaymentMessages(db, client),
        },
        {
          provide: ReceiveWebhook,
          inject: [MONGO_DATABASE, PaymentProviders],
          useFactory: (db: Db, providers: PaymentProviders) => new ReceiveWebhook(db, providers),
        },
        {
          provide: ProcessWebhooks,
          inject: [MONGO_DATABASE, PaymentProviders, ProcessAttempt],
          useFactory: (db: Db, providers: PaymentProviders, attempts: ProcessAttempt) =>
            new ProcessWebhooks(db, providers, attempts),
        },
        ...(config.EVENTFLOW_WORKLOAD !== 'http' ? paymentsWorkerProviders(config) : []),
        ...(config.EVENTFLOW_WORKLOAD === 'worker' ? [paymentsBrokerReadiness] : []),
      ],
    };
  }
}
