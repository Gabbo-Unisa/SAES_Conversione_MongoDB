import { z } from 'zod';
import { mailConfig, messageNamespaceSchema, workloadConfig } from '@eventflow/service-runtime';

export function readNotificationConfig(env: NodeJS.ProcessEnv) {
  return z
    .object({
      ...workloadConfig,
      ...mailConfig,
      NOTIFICATION_MONGODB_URL: z.string().startsWith('mongodb'),
      IDENTITY_ISSUER: z.url(),
      AMQP_URL: z.url().startsWith('amqp'),
      MESSAGE_NAMESPACE: messageNamespaceSchema,
      // I servizi a cui Notification chiede, con il suo token, a chi scrivere.
      ORDERS_URL: z.url(),
      RESERVATIONS_URL: z.url(),
      IDENTITY_URL: z.url(),
      NOTIFICATION_CLIENT_SECRET: z.string().min(32),
    })
    .parse(env);
}
export type NotificationConfig = ReturnType<typeof readNotificationConfig>;
