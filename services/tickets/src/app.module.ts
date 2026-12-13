import { Inject, Module, type DynamicModule } from '@nestjs/common';
import { HealthModule, Readiness, TokenVerifier } from '@eventflow/service-runtime';
import { MONGO_CLIENT, MONGO_DATABASE, MongoModule, pingMongo } from '@eventflow/mongo';
import type { Db, MongoClient } from 'mongodb';
import type { TicketsConfig } from './config';
import { BuyerTicketsController, TicketController } from './controller';
import { CheckInController } from './check-in.controller';
import { EventStaffController } from './event-staff.controller';
import { EventTicketsController } from './event-tickets.controller';
import { IssueTickets } from './issue';
import { QrCredentials } from './qr-credentials';
import { CheckIn } from './check-in';
import { StaffAssignments } from './assignments';
import { AssignedEvents } from './assigned-events';
import { Projections } from './projections';
import { TicketMessages } from './messages';
import { ticketsBrokerReadiness, ticketsWorkerProviders } from './worker-providers';

class TicketsReadiness {
  constructor(@Inject(Readiness) readiness: Readiness, @Inject(MONGO_DATABASE) db: Db) {
    readiness.register('mongodb', () => pingMongo(db));
  }
}

/**
 * Servizio Ticket (passo 4a, su MongoDB): biglietti e QR, assegnazioni dello staff agli eventi,
 * verifica dei biglietti e registrazione degli ingressi.
 */
@Module({})
export class AppModule {
  static configure(config: TicketsConfig): DynamicModule {
    const runWorkers = config.EVENTFLOW_WORKLOAD !== 'http';
    return {
      module: AppModule,
      imports: [
        HealthModule.forService('tickets'),
        MongoModule.forService({ url: config.TICKETS_MONGODB_URL, appName: 'tickets' }),
      ],
      controllers:
        config.EVENTFLOW_WORKLOAD === 'worker'
          ? []
          : [
              TicketController,
              BuyerTicketsController,
              CheckInController,
              EventStaffController,
              EventTicketsController,
            ],
      providers: [
        TicketsReadiness,
        {
          provide: TokenVerifier,
          useFactory: () => new TokenVerifier(config.IDENTITY_ISSUER, 'eventflow-tickets'),
        },
        { provide: QrCredentials, useFactory: () => new QrCredentials(config.TICKET_QR_KEYS) },
        {
          provide: CheckIn,
          inject: [MONGO_DATABASE, MONGO_CLIENT],
          useFactory: (db: Db, client: MongoClient) =>
            new CheckIn(db, client, config.ADMISSION_LEAD_MINUTES),
        },
        {
          provide: StaffAssignments,
          inject: [MONGO_DATABASE, MONGO_CLIENT],
          useFactory: (db: Db, client: MongoClient) => new StaffAssignments(db, client),
        },
        {
          provide: AssignedEvents,
          inject: [MONGO_DATABASE],
          useFactory: (db: Db) => new AssignedEvents(db, config.ADMISSION_LEAD_MINUTES),
        },
        {
          provide: TicketMessages,
          inject: [MONGO_DATABASE, MONGO_CLIENT, QrCredentials],
          useFactory: (db: Db, client: MongoClient, credentials: QrCredentials) =>
            new TicketMessages(
              new IssueTickets(db, client, credentials),
              new Projections(db, client),
            ),
        },
        ...(runWorkers ? ticketsWorkerProviders(config) : []),
        ...(config.EVENTFLOW_WORKLOAD === 'worker' ? [ticketsBrokerReadiness] : []),
      ],
    };
  }
}
