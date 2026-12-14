import type { FactoryProvider, Provider } from '@nestjs/common';
import { commerceRoutes } from '@eventflow/event-contracts';
import { Broker, MessageWorker } from '@eventflow/messaging';
import { MONGO_CLIENT, MONGO_DATABASE, MongoOutbox } from '@eventflow/mongo';
import { Mailpit, MailWorker, Readiness } from '@eventflow/service-runtime';
import type { Db, MongoClient } from 'mongodb';
import { ServiceRecipients } from './clients';
import type { NotificationConfig } from './config';
import { Deliver } from './deliver';
import { NotificationMessages } from './messages';
import { MongoMailQueue } from './queue';

export function notificationWorkerProviders(config: NotificationConfig): Provider[] {
  return [
    {
      // Spedisce le email della coda.
      provide: MailWorker,
      inject: [MONGO_DATABASE, MONGO_CLIENT],
      useFactory: (db: Db, client: MongoClient) => {
        const queue = new MongoMailQueue(db, client);
        const delivery = new Deliver(
          db,
          client,
          queue,
          new ServiceRecipients(config),
          new Mailpit(config.MAILPIT_SMTP_PORT, 'notification', config.MAILPIT_SMTP_HOST),
          config.PUBLIC_ORIGIN,
        );
        return new MailWorker(
          queue,
          (id) => delivery.send(id),
          config.MAIL_DELIVERY_DISABLED !== 'true',
        );
      },
    },
    {
      // Riceve ordini completati ed eventi modificati; pubblica l'esito degli avvisi.
      provide: MessageWorker,
      inject: [MONGO_DATABASE, NotificationMessages],
      useFactory: (db: Db, messages: NotificationMessages) =>
        new MessageWorker(
          new Broker({
            url: config.AMQP_URL,
            namespace: config.MESSAGE_NAMESPACE,
            consumer: 'notification',
            routes: commerceRoutes,
          }),
          new MongoOutbox(db),
          (event) => messages.handle(event),
        ),
    },
  ];
}

export const notificationBrokerReadiness: FactoryProvider = {
  provide: 'BROKER_READINESS',
  inject: [Readiness, MessageWorker],
  useFactory: (readiness: Readiness, worker: MessageWorker) => {
    readiness.register('rabbitmq', async () => {
      if (!worker.broker.ready) throw new Error('RabbitMQ non raggiungibile');
    });
    return readiness;
  },
};
