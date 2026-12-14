/**
 * Crea la coda di Analytics durante l'installazione, prima della copia dei dati di prima: quello che
 * gli altri servizi pubblicano da qui in poi resta in coda finché Analytics non parte. Senza, su un
 * sito già acceso si perderebbe ciò che succede tra la copia e l'avvio dei servizi nuovi.
 */
import { z } from 'zod';
import { commerceRoutes } from '@eventflow/event-contracts';
import { Broker } from '@eventflow/messaging';

export function declareAnalyticsQueue(env: NodeJS.ProcessEnv) {
  const config = z
    .object({
      AMQP_URL: z.string().startsWith('amqp'),
      MESSAGE_NAMESPACE: z.string().min(1).default('eventflow'),
    })
    .parse(env);
  return new Broker({
    url: config.AMQP_URL,
    namespace: config.MESSAGE_NAMESPACE,
    consumer: 'analytics',
    routes: { analytics: commerceRoutes.analytics },
  }).declare();
}

if (require.main === module)
  declareAnalyticsQueue(process.env).catch((error: unknown) => {
    console.error('Coda di Analytics non creata.', error);
    process.exitCode = 1;
  });
