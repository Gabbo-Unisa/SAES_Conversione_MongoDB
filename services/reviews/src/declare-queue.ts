/**
 * Crea la coda di Review durante l'installazione, prima della copia dei dati di prima: quello che
 * gli altri servizi pubblicano da qui in poi resta in coda finché Review non parte. Senza, su un
 * sito già acceso si perderebbe ciò che succede tra la copia e l'avvio del servizio nuovo.
 */
import { z } from 'zod';
import { commerceRoutes } from '@eventflow/event-contracts';
import { Broker } from '@eventflow/messaging';

export function declareReviewsQueue(env: NodeJS.ProcessEnv) {
  const config = z
    .object({
      AMQP_URL: z.string().startsWith('amqp'),
      MESSAGE_NAMESPACE: z.string().min(1).default('eventflow'),
    })
    .parse(env);
  return new Broker({
    url: config.AMQP_URL,
    namespace: config.MESSAGE_NAMESPACE,
    consumer: 'reviews',
    routes: { reviews: commerceRoutes.reviews },
  }).declare();
}

if (require.main === module)
  declareReviewsQueue(process.env).catch((error: unknown) => {
    console.error('Coda di Review non creata.', error);
    process.exitCode = 1;
  });
