import type { FactoryProvider, Provider } from '@nestjs/common';
import { commerceRoutes } from '@eventflow/event-contracts';
import { Broker, MessageWorker } from '@eventflow/messaging';
import { MONGO_DATABASE, MongoOutbox } from '@eventflow/mongo';
import { Readiness } from '@eventflow/service-runtime';
import type { Db } from 'mongodb';
import type { ReservationsConfig } from './config';
import { SaleMessages } from './sales/messages';

export function reservationsWorkerProviders(config: ReservationsConfig): Provider[] {
  return [
    {
      // Riceve i comandi di Event sulle vendite; pubblica l'outbox (scadenze, risposte, avvisi).
      provide: MessageWorker,
      inject: [MONGO_DATABASE, SaleMessages],
      useFactory: (db: Db, messages: SaleMessages) =>
        new MessageWorker(
          new Broker({
            url: config.AMQP_URL,
            namespace: config.MESSAGE_NAMESPACE,
            consumer: 'reservations',
            routes: commerceRoutes,
            // Le code del vecchio Booking su PostgreSQL (passo 4c): qui si tolgono.
            retired: ['booking', 'booking-refunds'],
          }),
          new MongoOutbox(db),
          (event) => messages.handle(event),
        ),
    },
  ];
}

export const reservationsBrokerReadiness: FactoryProvider = {
  provide: 'BROKER_READINESS',
  inject: [Readiness, MessageWorker],
  useFactory: (readiness: Readiness, worker: MessageWorker) => {
    readiness.register('rabbitmq', async () => {
      if (!worker.broker.ready) throw new Error('RabbitMQ non raggiungibile');
    });
    return readiness;
  },
};
