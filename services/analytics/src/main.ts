import 'reflect-metadata';
import { localServicePorts, readServiceConfig, startApplication } from '@eventflow/service-runtime';
import { AppModule } from './app.module';
import { readAnalyticsConfig } from './config';

const config = readServiceConfig(process.env, {
  name: 'analytics',
  port: localServicePorts.analytics,
});

async function start() {
  await startApplication(AppModule.configure(readAnalyticsConfig(process.env)), config);
}

start().catch(() => {
  console.error('Analytics non è partito. Controlla MongoDB, Identity e RabbitMQ.');
  process.exitCode = 1;
});
