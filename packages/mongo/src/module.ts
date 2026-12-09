import {
  Inject,
  Injectable,
  Module,
  type DynamicModule,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Db, MongoClient } from 'mongodb';
import { createMongoClient, databaseName } from './client';

/** Nomi con cui i servizi ricevono il client e il database (dependency injection di NestJS). */
export const MONGO_CLIENT = 'MONGO_CLIENT';
export const MONGO_DATABASE = 'MONGO_DATABASE';

export type MongoModuleOptions = {
  /** Indirizzo con utente, password e database del servizio, per esempio TICKETS_MONGODB_URL. */
  url: string;
  /** Nome del servizio, visibile nei log di MongoDB. */
  appName: string;
};

@Injectable()
class MongoConnection implements OnApplicationShutdown {
  constructor(@Inject(MONGO_CLIENT) private readonly client: MongoClient) {}
  async onApplicationShutdown() {
    await this.client.close();
  }
}

/**
 * Collega un microservizio al suo database. All'avvio apre la connessione: se MongoDB non
 * risponde, il servizio non parte e Docker lo riavvia. Allo spegnimento la chiude.
 *
 *   imports: [MongoModule.forService({ url: config.TICKETS_MONGODB_URL, appName: 'saes-tickets' })]
 *   constructor(@Inject(MONGO_DATABASE) private readonly db: Db) {}
 */
@Module({})
export class MongoModule {
  static forService({ url, appName }: MongoModuleOptions): DynamicModule {
    const database = databaseName(url);
    return {
      module: MongoModule,
      providers: [
        {
          provide: MONGO_CLIENT,
          useFactory: () => createMongoClient(url, appName).connect(),
        },
        {
          provide: MONGO_DATABASE,
          inject: [MONGO_CLIENT],
          useFactory: (client: MongoClient): Db => client.db(database),
        },
        MongoConnection,
      ],
      exports: [MONGO_CLIENT, MONGO_DATABASE],
    };
  }
}
