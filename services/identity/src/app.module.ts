import { Inject, Module, type DynamicModule } from '@nestjs/common';
import { HealthModule, Readiness, TokenVerifier } from '@eventflow/service-runtime';
import {
  MONGO_CLIENT,
  MONGO_DATABASE,
  MongoModule,
  MongoOutbox,
  pingMongo,
} from '@eventflow/mongo';
import { Broker, MessageWorker } from '@eventflow/messaging';
import { commerceRoutes } from '@eventflow/event-contracts';
import type { Db, MongoClient } from 'mongodb';
import { createAuth, type Auth } from './auth';
import type { IdentityConfig } from './config';
import { AdminGuard, ManagerGuard } from './access';
import { UserContactsController } from './contacts/contacts.controller';
import { OrganizersController } from './organizers/organizers.controller';
import { OrganizersService } from './organizers/organizers.service';
import { StaffController } from './staff/staff.controller';
import { StaffService } from './staff/staff.service';

export const AUTH = Symbol('AUTH');

class IdentityReadiness {
  constructor(
    @Inject(Readiness) readiness: Readiness,
    @Inject(MONGO_DATABASE) db: Db,
    @Inject(MessageWorker) worker: MessageWorker,
  ) {
    readiness.register('mongodb', () => pingMongo(db));
    readiness.register('rabbitmq', async () => {
      if (!worker.broker.ready) throw new Error('RabbitMQ non raggiungibile');
    });
  }
}

@Module({})
export class AppModule {
  static configure(config: IdentityConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        HealthModule.forService('identity'),
        MongoModule.forService({ url: config.IDENTITY_MONGODB_URL, appName: 'identity' }),
      ],
      controllers: [OrganizersController, StaffController, UserContactsController],
      providers: [
        IdentityReadiness,
        {
          provide: AUTH,
          inject: [MONGO_DATABASE, MONGO_CLIENT],
          useFactory: (db: Db, client: MongoClient) => createAuth(config, db, client),
        },
        {
          provide: TokenVerifier,
          useFactory: () => new TokenVerifier(config.IDENTITY_ISSUER, 'eventflow-identity'),
        },
        AdminGuard,
        ManagerGuard,
        ...[OrganizersService, StaffService].map((service) => ({
          provide: service,
          inject: [MONGO_DATABASE, MONGO_CLIENT, AUTH],
          useFactory: (db: Db, client: MongoClient, auth: Auth) => new service(db, client, auth),
        })),
        {
          // Pubblica su RabbitMQ i messaggi dell'outbox (organizzatori e addetti).
          provide: MessageWorker,
          inject: [MONGO_DATABASE],
          useFactory: (db: Db) =>
            new MessageWorker(
              new Broker({
                url: config.AMQP_URL,
                namespace: config.MESSAGE_NAMESPACE,
                consumer: 'identity',
                routes: commerceRoutes,
              }),
              new MongoOutbox(db),
              // Identity non riceve messaggi: la sua coda resta vuota.
              async () => {},
            ),
        },
      ],
    };
  }
}
