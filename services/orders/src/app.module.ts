import { Inject, Module, type DynamicModule } from '@nestjs/common';
import { MONGO_CLIENT, MONGO_DATABASE, MongoModule, pingMongo } from '@eventflow/mongo';
import {
  ClientCredentials,
  HealthModule,
  probeIdentity,
  Readiness,
  SecretBox,
  TokenVerifier,
} from '@eventflow/service-runtime';
import type { Db, MongoClient } from 'mongodb';
import type { OrdersConfig } from './config';
import { CommissionController } from './commission/controller';
import { CommissionRates } from './commission/rates';
import { ContactVault } from './contact';
import {
  InternalOrdersController,
  OrderController,
  OrganizerOrdersController,
} from './controllers';
import { OrderMessages } from './messages';
import { PaymentsClient, ReservationsClient } from './purchase/clients';
import { StaleOrders } from './purchase/stale-orders';
import { StartPurchase } from './purchase/start';
import { OrderReader } from './reading/reader';
import { ordersBrokerReadiness, ordersWorkerProviders } from './worker-providers';

/**
 * Servizio Order (passo 4c, su MongoDB): ordini, commissione e regia dell'acquisto tra
 * Reservation, Payment e Ticket.
 */
@Module({})
export class AppModule {
  static configure(config: OrdersConfig): DynamicModule {
    class OrdersReadiness {
      constructor(@Inject(Readiness) readiness: Readiness, @Inject(MONGO_DATABASE) db: Db) {
        readiness.register('mongodb', () => pingMongo(db));
        readiness.register('identity', () => probeIdentity(config.IDENTITY_ISSUER));
      }
    }
    return {
      module: AppModule,
      imports: [
        HealthModule.forService('orders'),
        MongoModule.forService({ url: config.ORDERS_MONGODB_URL, appName: 'orders' }),
      ],
      controllers:
        config.EVENTFLOW_WORKLOAD === 'worker'
          ? []
          : [
              OrderController,
              OrganizerOrdersController,
              CommissionController,
              InternalOrdersController,
            ],
      providers: [
        OrdersReadiness,
        {
          provide: TokenVerifier,
          useFactory: () => new TokenVerifier(config.IDENTITY_ISSUER, 'eventflow-orders'),
        },
        {
          provide: ClientCredentials,
          useFactory: () =>
            new ClientCredentials(
              config.IDENTITY_ISSUER,
              'eventflow-orders',
              config.ORDERS_CLIENT_SECRET,
            ),
        },
        {
          provide: ReservationsClient,
          inject: [ClientCredentials],
          useFactory: (credentials: ClientCredentials) =>
            new ReservationsClient(config.RESERVATIONS_URL, credentials),
        },
        {
          provide: PaymentsClient,
          inject: [ClientCredentials],
          useFactory: (credentials: ClientCredentials) =>
            new PaymentsClient(config.PAYMENTS_URL, credentials),
        },
        {
          provide: ContactVault,
          useFactory: () => new ContactVault(new SecretBox(config.ORDERS_CONTACT_KEY)),
        },
        {
          provide: StartPurchase,
          inject: [MONGO_DATABASE, MONGO_CLIENT, ReservationsClient, PaymentsClient, ContactVault],
          useFactory: (
            db: Db,
            client: MongoClient,
            reservations: ReservationsClient,
            payments: PaymentsClient,
            contacts: ContactVault,
          ) => new StartPurchase(db, client, reservations, payments, contacts),
        },
        {
          provide: StaleOrders,
          inject: [MONGO_DATABASE, MONGO_CLIENT, ReservationsClient],
          useFactory: (db: Db, client: MongoClient, reservations: ReservationsClient) =>
            new StaleOrders(db, client, reservations, config.EVENTFLOW_WORKLOAD !== 'http'),
        },
        {
          provide: CommissionRates,
          inject: [MONGO_DATABASE],
          useFactory: (db: Db) => new CommissionRates(db, config.COMMISSION_PERCENT),
        },
        {
          provide: OrderMessages,
          inject: [MONGO_DATABASE, MONGO_CLIENT, ReservationsClient, CommissionRates],
          useFactory: (
            db: Db,
            client: MongoClient,
            reservations: ReservationsClient,
            commission: CommissionRates,
          ) => new OrderMessages(db, client, reservations, commission),
        },
        {
          provide: OrderReader,
          inject: [MONGO_DATABASE, ContactVault],
          useFactory: (db: Db, contacts: ContactVault) => new OrderReader(db, contacts),
        },
        ...(config.EVENTFLOW_WORKLOAD !== 'http' ? ordersWorkerProviders(config) : []),
        ...(config.EVENTFLOW_WORKLOAD === 'worker' ? [ordersBrokerReadiness] : []),
      ],
    };
  }
}
