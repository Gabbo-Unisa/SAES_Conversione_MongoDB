import type { FactoryProvider, Provider } from '@nestjs/common';
import { commerceRoutes } from '@eventflow/event-contracts';
import { Broker, MessageWorker } from '@eventflow/messaging';
import { MONGO_CLIENT, MONGO_DATABASE, MongoOutbox } from '@eventflow/mongo';
import { Readiness } from '@eventflow/service-runtime';
import type { Db, MongoClient } from 'mongodb';
import type { EventsConfig } from './config';
import { EventMessages } from './messages';
import { StatisticsConsumer } from './statistics/consumer';

const STATISTICS_WORKER = 'STATISTICS_WORKER';

export function eventsWorkerProviders(config: EventsConfig): Provider[] {
  const broker = { url: config.AMQP_URL, namespace: config.MESSAGE_NAMESPACE };
  return [
    {
      // Riceve organizzatori e conferme di vendita; pubblica l'outbox (evento.* e messe in vendita).
      provide: MessageWorker,
      inject: [MONGO_DATABASE, EventMessages],
      useFactory: (db: Db, messages: EventMessages) =>
        new MessageWorker(
          new Broker({
            ...broker,
            consumer: 'events',
            routes: commerceRoutes,
            // Le code del vecchio catalogo su PostgreSQL (passo 4b): qui si tolgono.
            retired: ['catalog', 'catalog-refunds'],
          }),
          new MongoOutbox(db),
          (event) => messages.handle(event),
        ),
    },
    {
      // Dati di vendita per i cruscotti, su una coda separata: se si ferma, il resto va avanti.
      provide: STATISTICS_WORKER,
      inject: [MONGO_DATABASE, MONGO_CLIENT],
      useFactory: (db: Db, client: MongoClient) => {
        const statistics = new StatisticsConsumer(db, client);
        return new MessageWorker(
          new Broker({ ...broker, consumer: 'statistics', routes: commerceRoutes }),
          undefined,
          (event) => statistics.handle(event),
        );
      },
    },
  ];
}

export const eventsBrokerReadiness: FactoryProvider = {
  provide: 'BROKER_READINESS',
  inject: [Readiness, MessageWorker, STATISTICS_WORKER],
  useFactory: (readiness: Readiness, worker: MessageWorker, statistics: MessageWorker) => {
    readiness.register('rabbitmq', async () => {
      if (!worker.broker.ready || !statistics.broker.ready)
        throw new Error('RabbitMQ non raggiungibile');
    });
    return readiness;
  },
};
