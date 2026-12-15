import type { FactoryProvider, Provider } from '@nestjs/common';
import { commerceRoutes } from '@eventflow/event-contracts';
import { Broker, MessageWorker } from '@eventflow/messaging';
import { MONGO_CLIENT, MONGO_DATABASE, MongoOutbox } from '@eventflow/mongo';
import { Mailpit, MailWorker, Readiness, SmtpRelay } from '@eventflow/service-runtime';
import type { Db, MongoClient } from 'mongodb';
import { logRelayError, MailChannels } from './channels';
import { ServiceRecipients } from './clients';
import { collections } from './collections';
import type { NotificationConfig } from './config';
import { Deliver } from './deliver';
import { NotificationMessages } from './messages';
import { MongoMailQueue } from './queue';

/**
 * Il server di posta vero, se configurato. All'avvio si controllano le credenziali: l'esito si vede
 * nel registro, ma un server esterno che non risponde non ferma il servizio.
 */
function mailRelay({
  SMTP_HOST,
  SMTP_PORT,
  SMTP_USER,
  SMTP_PASSWORD,
  SMTP_FROM,
}: NotificationConfig) {
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASSWORD) {
    console.log(JSON.stringify({ kind: 'mail_relay_off' }));
    return undefined;
  }
  const relay = new SmtpRelay({
    host: SMTP_HOST,
    port: SMTP_PORT,
    user: SMTP_USER,
    password: SMTP_PASSWORD,
    from: SMTP_FROM ?? SMTP_USER,
  });
  relay.verify().then(
    () => console.log(JSON.stringify({ kind: 'mail_relay_ready' })),
    (error: unknown) => logRelayError('mail_relay_unavailable', error),
  );
  return relay;
}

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
          new MailChannels(
            new Mailpit(config.MAILPIT_SMTP_PORT, 'notification', config.MAILPIT_SMTP_HOST),
            mailRelay(config),
            collections(db).deliveries,
          ),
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
