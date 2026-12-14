import { Inject, Module, type DynamicModule } from '@nestjs/common';
import { MONGO_CLIENT, MONGO_DATABASE, MongoModule, pingMongo } from '@eventflow/mongo';
import { HealthModule, probeIdentity, Readiness, TokenVerifier } from '@eventflow/service-runtime';
import type { Db, MongoClient } from 'mongodb';
import type { AnalyticsConfig } from './config';
import { AnalyticsMessages } from './consumer';
import { PlatformReportsController } from './platform/controller';
import { PlatformReports } from './platform/reports';
import { StatisticsController } from './statistics/controller';
import { StatisticsReport } from './statistics/report';
import { analyticsBrokerReadiness, analyticsWorkerProviders } from './worker-providers';

/**
 * Servizio Analytics (passo 6a): i cruscotti dell'organizzatore (UC-REP-02) e dell'amministratore
 * (UC-REP-03, UC-REP-04, UC-ADM-04). Ha il suo database su MongoDB, riempito dai messaggi.
 */
@Module({})
export class AppModule {
  static configure(config: AnalyticsConfig): DynamicModule {
    class AnalyticsReadiness {
      constructor(@Inject(Readiness) readiness: Readiness, @Inject(MONGO_DATABASE) db: Db) {
        readiness.register('mongodb', () => pingMongo(db));
        readiness.register('identity', () => probeIdentity(config.IDENTITY_ISSUER));
      }
    }
    const withDatabase = <T>(type: new (db: Db, client: MongoClient) => T) => ({
      provide: type,
      inject: [MONGO_DATABASE, MONGO_CLIENT],
      useFactory: (db: Db, client: MongoClient) => new type(db, client),
    });
    return {
      module: AppModule,
      imports: [
        HealthModule.forService('analytics'),
        MongoModule.forService({ url: config.ANALYTICS_MONGODB_URL, appName: 'analytics' }),
      ],
      controllers:
        config.EVENTFLOW_WORKLOAD === 'worker'
          ? []
          : [StatisticsController, PlatformReportsController],
      providers: [
        AnalyticsReadiness,
        {
          provide: TokenVerifier,
          useFactory: () => new TokenVerifier(config.IDENTITY_ISSUER, 'eventflow-analytics'),
        },
        withDatabase(StatisticsReport),
        withDatabase(PlatformReports),
        withDatabase(AnalyticsMessages),
        ...(config.EVENTFLOW_WORKLOAD !== 'http' ? analyticsWorkerProviders(config) : []),
        ...(config.EVENTFLOW_WORKLOAD === 'worker' ? [analyticsBrokerReadiness] : []),
      ],
    };
  }
}
