import { Inject, Module, type DynamicModule } from '@nestjs/common';
import { MONGO_CLIENT, MONGO_DATABASE, MongoModule, pingMongo } from '@eventflow/mongo';
import { HealthModule, probeIdentity, Readiness, TokenVerifier } from '@eventflow/service-runtime';
import type { Db, MongoClient } from 'mongodb';
import type { ReviewsConfig } from './config';
import { ReviewsMessages } from './consumer';
import { ReviewsController } from './reviews/controller';
import { ReviewsService } from './reviews/service';
import { reviewsBrokerReadiness, reviewsWorkerProviders } from './worker-providers';

/**
 * Servizio Review (passo 7b): voti e recensioni degli eventi conclusi (UC-CAT-02). Ha il suo
 * database su MongoDB, riempito dai messaggi di Event e di Ticket.
 */
@Module({})
export class AppModule {
  static configure(config: ReviewsConfig): DynamicModule {
    class ReviewsReadiness {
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
        HealthModule.forService('reviews'),
        MongoModule.forService({ url: config.REVIEWS_MONGODB_URL, appName: 'reviews' }),
      ],
      controllers: config.EVENTFLOW_WORKLOAD === 'worker' ? [] : [ReviewsController],
      providers: [
        ReviewsReadiness,
        {
          provide: TokenVerifier,
          useFactory: () => new TokenVerifier(config.IDENTITY_ISSUER, 'eventflow-reviews'),
        },
        withDatabase(ReviewsService),
        withDatabase(ReviewsMessages),
        ...(config.EVENTFLOW_WORKLOAD !== 'http' ? reviewsWorkerProviders(config) : []),
        ...(config.EVENTFLOW_WORKLOAD === 'worker' ? [reviewsBrokerReadiness] : []),
      ],
    };
  }
}
