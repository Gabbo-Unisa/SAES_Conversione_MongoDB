import { z } from 'zod';
import { messageNamespaceSchema, workloadConfig } from '@eventflow/service-runtime';

export function readReviewsConfig(env: NodeJS.ProcessEnv) {
  return z
    .object({
      ...workloadConfig,
      REVIEWS_MONGODB_URL: z.string().startsWith('mongodb'),
      IDENTITY_ISSUER: z.url(),
      AMQP_URL: z.url().startsWith('amqp'),
      MESSAGE_NAMESPACE: messageNamespaceSchema,
    })
    .parse(env);
}
export type ReviewsConfig = ReturnType<typeof readReviewsConfig>;
