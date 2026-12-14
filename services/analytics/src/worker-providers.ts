import type { FactoryProvider, Provider } from '@nestjs/common';
import { commerceRoutes } from '@eventflow/event-contracts';
import { Broker, MessageWorker } from '@eventflow/messaging';
import { Readiness } from '@eventflow/service-runtime';
import type { AnalyticsConfig } from './config';
import { AnalyticsMessages } from './consumer';

export function analyticsWorkerProviders(config: AnalyticsConfig): Provider[] {
  return [
    {
      // Riceve soltanto: Analytics non pubblica messaggi.
      provide: MessageWorker,
      inject: [AnalyticsMessages],
      useFactory: (messages: AnalyticsMessages) =>
        new MessageWorker(
          new Broker({
            url: config.AMQP_URL,
            namespace: config.MESSAGE_NAMESPACE,
            consumer: 'analytics',
            routes: commerceRoutes,
            // Le statistiche stavano in Event: la loro coda non la legge più nessuno.
            retired: ['statistics'],
          }),
          undefined,
          (event) => messages.handle(event),
        ),
    },
  ];
}

export const analyticsBrokerReadiness: FactoryProvider = {
  provide: 'BROKER_READINESS',
  inject: [Readiness, MessageWorker],
  useFactory: (readiness: Readiness, worker: MessageWorker) => {
    readiness.register('rabbitmq', async () => {
      if (!worker.broker.ready) throw new Error('RabbitMQ non raggiungibile');
    });
    return readiness;
  },
};
