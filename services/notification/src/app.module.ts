import { Inject, Module, type DynamicModule } from '@nestjs/common';
import { MONGO_CLIENT, MONGO_DATABASE, MongoModule, pingMongo } from '@eventflow/mongo';
import { HealthModule, probeIdentity, Readiness } from '@eventflow/service-runtime';
import type { Db, MongoClient } from 'mongodb';
import type { NotificationConfig } from './config';
import { NotificationMessages } from './messages';
import { notificationBrokerReadiness, notificationWorkerProviders } from './worker-providers';

/**
 * Servizio Notification (passo 6b): le email di conferma d'acquisto (UC-ACQ-03, 9a) e gli avvisi di
 * variazione (UC-EVT-02, 3a). Non ha API: lavora sui messaggi e spedisce con SMTP.
 */
@Module({})
export class AppModule {
  static configure(config: NotificationConfig): DynamicModule {
    class NotificationReadiness {
      constructor(@Inject(Readiness) readiness: Readiness, @Inject(MONGO_DATABASE) db: Db) {
        readiness.register('mongodb', () => pingMongo(db));
        readiness.register('identity', () => probeIdentity(config.IDENTITY_ISSUER));
      }
    }
    return {
      module: AppModule,
      imports: [
        HealthModule.forService('notification'),
        MongoModule.forService({ url: config.NOTIFICATION_MONGODB_URL, appName: 'notification' }),
      ],
      providers: [
        NotificationReadiness,
        {
          provide: NotificationMessages,
          inject: [MONGO_DATABASE, MONGO_CLIENT],
          useFactory: (db: Db, client: MongoClient) => new NotificationMessages(db, client),
        },
        ...(config.EVENTFLOW_WORKLOAD !== 'http' ? notificationWorkerProviders(config) : []),
        ...(config.EVENTFLOW_WORKLOAD === 'worker' ? [notificationBrokerReadiness] : []),
      ],
    };
  }
}
