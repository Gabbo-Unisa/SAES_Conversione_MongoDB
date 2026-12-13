import type { FactoryProvider, Provider } from '@nestjs/common';
import { commerceRoutes } from '@eventflow/event-contracts';
import { Broker, MessageWorker } from '@eventflow/messaging';
import { MONGO_DATABASE, MongoOutbox } from '@eventflow/mongo';
import { Readiness } from '@eventflow/service-runtime';
import type { Db } from 'mongodb';
import type { OrdersConfig } from './config';
import { OrderMessages } from './messages';

export function ordersWorkerProviders(config: OrdersConfig): Provider[] {
  return [
    {
      // Riceve esiti, scadenze e biglietti pronti; pubblica l'outbox (ordine.* e avvisi).
      provide: MessageWorker,
      inject: [MONGO_DATABASE, OrderMessages],
      useFactory: (db: Db, messages: OrderMessages) =>
        new MessageWorker(
          new Broker({
            url: config.AMQP_URL,
            namespace: config.MESSAGE_NAMESPACE,
            consumer: 'orders',
            routes: commerceRoutes,
          }),
          new MongoOutbox(db),
          (event) => messages.handle(event),
        ),
    },
  ];
}

export const ordersBrokerReadiness: FactoryProvider = {
  provide: 'BROKER_READINESS',
  inject: [Readiness, MessageWorker],
  useFactory: (readiness: Readiness, worker: MessageWorker) => {
    readiness.register('rabbitmq', async () => {
      if (!worker.broker.ready) throw new Error('RabbitMQ non raggiungibile');
    });
    return readiness;
  },
};
