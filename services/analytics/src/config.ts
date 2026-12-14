import { z } from 'zod';
import { messageNamespaceSchema, workloadConfig } from '@eventflow/service-runtime';

export function readAnalyticsConfig(env: NodeJS.ProcessEnv) {
  return z
    .object({
      ...workloadConfig,
      ANALYTICS_MONGODB_URL: z.string().startsWith('mongodb'),
      IDENTITY_ISSUER: z.url(),
      AMQP_URL: z.url().startsWith('amqp'),
      MESSAGE_NAMESPACE: messageNamespaceSchema,
    })
    .parse(env);
}
export type AnalyticsConfig = ReturnType<typeof readAnalyticsConfig>;
