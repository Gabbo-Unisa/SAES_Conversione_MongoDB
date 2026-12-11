import type { FactoryProvider, Provider } from '@nestjs/common';
import { commerceRoutes } from '@eventflow/event-contracts';
import { Broker, MessageWorker } from '@eventflow/messaging';
import { MONGO_DATABASE, MongoOutbox } from '@eventflow/mongo';
import { MailWorker, Readiness } from '@eventflow/service-runtime';
import type { Db } from 'mongodb';
import type { TicketsConfig } from './config';
import { DeliverTickets } from './deliver';
import { MongoMailQueue } from './mail-queue';
import { TicketMessages } from './messages';

export function ticketsWorkerProviders(config: TicketsConfig): Provider[] {
  return [
    {
      // Email con i biglietti, dalla coda su MongoDB.
      provide: MailWorker,
      inject: [MONGO_DATABASE],
      useFactory: (db: Db) => {
        const delivery = new DeliverTickets(config);
        return new MailWorker(
          new MongoMailQueue(db),
          (id) => delivery.send(id),
          config.MAIL_DELIVERY_DISABLED !== 'true',
        );
      },
    },
    {
      // Riceve ordini, eventi e addetti; pubblica l'outbox (avvisi in tempo reale).
      provide: MessageWorker,
      inject: [MONGO_DATABASE, TicketMessages],
      useFactory: (db: Db, messages: TicketMessages) =>
        new MessageWorker(
          new Broker({
            url: config.AMQP_URL,
            namespace: config.MESSAGE_NAMESPACE,
            consumer: 'tickets',
            routes: commerceRoutes,
            // I rimborsi dei biglietti sono esclusi dalla traccia (passo 4a): via la loro coda.
            retired: ['ticket-refunds'],
          }),
          new MongoOutbox(db),
          (event) => messages.handle(event),
        ),
    },
  ];
}

export const ticketsBrokerReadiness: FactoryProvider = {
  provide: 'BROKER_READINESS',
  inject: [Readiness, MessageWorker],
  useFactory: (readiness: Readiness, worker: MessageWorker) => {
    readiness.register('rabbitmq', async () => {
      if (!worker.broker.ready) throw new Error('RabbitMQ non raggiungibile');
    });
    return readiness;
  },
};
