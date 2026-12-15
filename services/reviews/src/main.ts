import 'reflect-metadata';
import { localServicePorts, readServiceConfig, startApplication } from '@eventflow/service-runtime';
import { AppModule } from './app.module';
import { readReviewsConfig } from './config';

const config = readServiceConfig(process.env, {
  name: 'reviews',
  port: localServicePorts.reviews,
});

async function start() {
  await startApplication(AppModule.configure(readReviewsConfig(process.env)), config);
}

start().catch(() => {
  console.error('Review non è partito. Controlla MongoDB, Identity e RabbitMQ.');
  process.exitCode = 1;
});
