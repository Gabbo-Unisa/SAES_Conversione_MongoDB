import { Inject, Module, type DynamicModule } from '@nestjs/common';
import { HealthModule, Readiness } from '@eventflow/service-runtime';
import { MONGO_CLIENT, MONGO_DATABASE, MongoModule, pingMongo } from '@eventflow/mongo';
import type { Db, MongoClient } from 'mongodb';
import { createAuth } from './auth';
import type { IdentityConfig } from './config';

export const AUTH = Symbol('AUTH');

class IdentityReadiness {
  constructor(@Inject(Readiness) readiness: Readiness, @Inject(MONGO_DATABASE) db: Db) {
    readiness.register('mongodb', () => pingMongo(db));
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
      providers: [
        IdentityReadiness,
        {
          provide: AUTH,
          inject: [MONGO_DATABASE, MONGO_CLIENT],
          useFactory: (db: Db, client: MongoClient) => createAuth(config, db, client),
        },
      ],
    };
  }
}
