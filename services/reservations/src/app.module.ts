import { Inject, Module, type DynamicModule } from '@nestjs/common';
import { MONGO_CLIENT, MONGO_DATABASE, MongoModule, pingMongo } from '@eventflow/mongo';
import { HealthModule, probeIdentity, Readiness, TokenVerifier } from '@eventflow/service-runtime';
import type { Db, MongoClient } from 'mongodb';
import type { ReservationsConfig } from './config';
import { EventHoldersController } from './reservations/holders.controller';
import { ReservationLifecycle } from './reservations/lifecycle';
import { ReservationPaymentController } from './reservations/payment.controller';
import { ReservationController } from './reservations/reservation.controller';
import { Reserve } from './reservations/reserve';
import { ReservationTimer } from './reservations/timer';
import { SaleMessages } from './sales/messages';
import { SaleReader } from './sales/sale-reader';
import { SaleController, SaleCountsController } from './sales/sale.controller';
import { reservationsBrokerReadiness, reservationsWorkerProviders } from './worker-providers';

/**
 * Servizio Reservation (passo 4c, su MongoDB): posti in vendita, prenotazioni e loro scadenza. È
 * l'unico a decidere di chi è un posto.
 */
@Module({})
export class AppModule {
  static configure(config: ReservationsConfig): DynamicModule {
    class ReservationsReadiness {
      constructor(@Inject(Readiness) readiness: Readiness, @Inject(MONGO_DATABASE) db: Db) {
        readiness.register('mongodb', () => pingMongo(db));
        readiness.register('identity', () => probeIdentity(config.IDENTITY_ISSUER));
      }
    }
    const runsWorkers = config.EVENTFLOW_WORKLOAD !== 'http';
    return {
      module: AppModule,
      imports: [
        HealthModule.forService('reservations'),
        MongoModule.forService({ url: config.RESERVATIONS_MONGODB_URL, appName: 'reservations' }),
      ],
      controllers:
        config.EVENTFLOW_WORKLOAD === 'worker'
          ? []
          : [
              SaleController,
              SaleCountsController,
              ReservationController,
              ReservationPaymentController,
              EventHoldersController,
            ],
      providers: [
        ReservationsReadiness,
        {
          provide: TokenVerifier,
          useFactory: () => new TokenVerifier(config.IDENTITY_ISSUER, 'eventflow-reservations'),
        },
        {
          provide: Reserve,
          inject: [MONGO_DATABASE, MONGO_CLIENT],
          useFactory: (db: Db, client: MongoClient) =>
            new Reserve(db, client, {
              minutes: config.RESERVATION_MINUTES,
              maxTickets: config.MAX_TICKETS_PER_RESERVATION,
            }),
        },
        {
          provide: ReservationLifecycle,
          inject: [MONGO_DATABASE, MONGO_CLIENT],
          useFactory: (db: Db, client: MongoClient) =>
            new ReservationLifecycle(db, client, config.PAYMENT_WAIT_SECONDS),
        },
        {
          provide: ReservationTimer,
          inject: [MONGO_DATABASE, ReservationLifecycle],
          useFactory: (db: Db, lifecycle: ReservationLifecycle) =>
            new ReservationTimer(db, lifecycle, runsWorkers),
        },
        {
          provide: SaleMessages,
          inject: [MONGO_DATABASE, MONGO_CLIENT],
          useFactory: (db: Db, client: MongoClient) => new SaleMessages(db, client),
        },
        {
          provide: SaleReader,
          inject: [MONGO_DATABASE, MONGO_CLIENT],
          useFactory: (db: Db, client: MongoClient) =>
            new SaleReader(db, client, {
              maxTickets: config.MAX_TICKETS_PER_RESERVATION,
              reservationMinutes: config.RESERVATION_MINUTES,
            }),
        },
        ...(runsWorkers ? reservationsWorkerProviders(config) : []),
        ...(config.EVENTFLOW_WORKLOAD === 'worker' ? [reservationsBrokerReadiness] : []),
      ],
    };
  }
}
