import type { FactoryProvider, Provider } from '@nestjs/common';
import { commerceRoutes } from '@eventflow/event-contracts';
import { Broker, MessageWorker } from '@eventflow/messaging';
import { MONGO_DATABASE, MongoOutbox } from '@eventflow/mongo';
import { Readiness } from '@eventflow/service-runtime';
import type { Db } from 'mongodb';
import type { EventsConfig } from './config';
import { EventMessages } from './messages';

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
            // Le code del vecchio catalogo su PostgreSQL (passo 4b) e quella dei dati di vendita,
            // ora di Analytics (passo 6a): qui si tolgono.
            retired: ['catalog', 'catalog-refunds', 'statistics'],
          }),
          new MongoOutbox(db),
          (event) => messages.handle(event),
        ),
    },
  ];
}

export const eventsBrokerReadiness: FactoryProvider = {
  provide: 'BROKER_READINESS',
  inject: [Readiness, MessageWorker],
  useFactory: (readiness: Readiness, worker: MessageWorker) => {
    readiness.register('rabbitmq', async () => {
      if (!worker.broker.ready) throw new Error('RabbitMQ non raggiungibile');
    });
    return readiness;
  },
};
