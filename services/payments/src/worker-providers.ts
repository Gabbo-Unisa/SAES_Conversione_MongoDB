import type { FactoryProvider, Provider } from '@nestjs/common';
import { commerceRoutes } from '@eventflow/event-contracts';
import { Broker, MessageWorker } from '@eventflow/messaging';
import { MONGO_DATABASE, MongoOutbox } from '@eventflow/mongo';
import { Readiness } from '@eventflow/service-runtime';
import type { Db } from 'mongodb';
import { ProcessAttempt } from './attempts/process';
import type { PaymentsConfig } from './config';
import { PaymentMessages } from './messages';
import { Reconciler } from './reconciler';
import { ProcessWebhooks } from './webhooks/process';

export function paymentsWorkerProviders(config: PaymentsConfig): Provider[] {
  return [
    {
      provide: Reconciler,
      inject: [ProcessAttempt, ProcessWebhooks],
      useFactory: (attempts: ProcessAttempt, webhooks: ProcessWebhooks) =>
        new Reconciler(attempts, webhooks),
    },
    {
      // Riceve gli ordini annullati; pubblica l'outbox (pagamento.esito e avvisi).
      provide: MessageWorker,
      inject: [MONGO_DATABASE, PaymentMessages],
      useFactory: (db: Db, messages: PaymentMessages) =>
        new MessageWorker(
          new Broker({
            url: config.AMQP_URL,
            namespace: config.MESSAGE_NAMESPACE,
            consumer: 'payments',
            routes: commerceRoutes,
            // I rimborsi automatici sono esclusi dalla traccia (passo 4c): via la loro coda.
            retired: ['payment-refunds'],
          }),
          new MongoOutbox(db),
          (event) => messages.handle(event),
        ),
    },
  ];
}

export const paymentsBrokerReadiness: FactoryProvider = {
  provide: 'BROKER_READINESS',
  inject: [Readiness, MessageWorker],
  useFactory: (readiness: Readiness, worker: MessageWorker) => {
    readiness.register('rabbitmq', async () => {
      if (!worker.broker.ready) throw new Error('RabbitMQ non raggiungibile');
    });
    return readiness;
  },
};
