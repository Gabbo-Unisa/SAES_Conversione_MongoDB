import type { FactoryProvider, Provider } from '@nestjs/common';
import { commerceRoutes } from '@eventflow/event-contracts';
import { Broker, MessageWorker } from '@eventflow/messaging';
import { Readiness } from '@eventflow/service-runtime';
import type { ReviewsConfig } from './config';
import { ReviewsMessages } from './consumer';

export function reviewsWorkerProviders(config: ReviewsConfig): Provider[] {
  return [
    {
      // Riceve soltanto: Review non pubblica messaggi. Si iscrive solo a evento.* e a
      // ingresso.registrato, e non riceve nient'altro.
      provide: MessageWorker,
      inject: [ReviewsMessages],
      useFactory: (messages: ReviewsMessages) =>
        new MessageWorker(
          new Broker({
            url: config.AMQP_URL,
            namespace: config.MESSAGE_NAMESPACE,
            consumer: 'reviews',
            routes: commerceRoutes,
          }),
          undefined,
          (event) => messages.handle(event),
        ),
    },
  ];
}

export const reviewsBrokerReadiness: FactoryProvider = {
  provide: 'BROKER_READINESS',
  inject: [Readiness, MessageWorker],
  useFactory: (readiness: Readiness, worker: MessageWorker) => {
    readiness.register('rabbitmq', async () => {
      if (!worker.broker.ready) throw new Error('RabbitMQ non raggiungibile');
    });
    return readiness;
  },
};
