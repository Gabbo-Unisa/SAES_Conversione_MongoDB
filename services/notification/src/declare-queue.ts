/**
 * Crea la coda di Notification durante l'installazione: quello che gli altri servizi pubblicano
 * prima che Notification parta resta in coda. Senza, una conferma o un avviso andrebbero persi.
 */
import { z } from 'zod';
import { commerceRoutes } from '@eventflow/event-contracts';
import { Broker } from '@eventflow/messaging';

export function declareNotificationQueue(env: NodeJS.ProcessEnv) {
  const config = z
    .object({
      AMQP_URL: z.string().startsWith('amqp'),
      MESSAGE_NAMESPACE: z.string().min(1).default('eventflow'),
    })
    .parse(env);
  return new Broker({
    url: config.AMQP_URL,
    namespace: config.MESSAGE_NAMESPACE,
    consumer: 'notification',
    routes: { notification: commerceRoutes.notification },
  }).declare();
}

if (require.main === module)
  declareNotificationQueue(process.env).catch((error: unknown) => {
    console.error('Coda di Notification non creata.', error);
    process.exitCode = 1;
  });
