import 'reflect-metadata';
import { localServicePorts, readServiceConfig, startApplication } from '@eventflow/service-runtime';
import { AppModule } from './app.module';
import { readNotificationConfig } from './config';

const config = readServiceConfig(process.env, {
  name: 'notification',
  port: localServicePorts.notification,
});

async function start() {
  await startApplication(AppModule.configure(readNotificationConfig(process.env)), config);
}

start().catch(() => {
  console.error('Notification non è partito. Controlla MongoDB, Identity e RabbitMQ.');
  process.exitCode = 1;
});
