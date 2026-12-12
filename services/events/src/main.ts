import 'reflect-metadata';
import { localServicePorts, readServiceConfig, startApplication } from '@eventflow/service-runtime';
import { AppModule } from './app.module';
import { readEventsConfig } from './config';

const config = readServiceConfig(process.env, { name: 'events', port: localServicePorts.events });

async function start() {
  await startApplication(AppModule.configure(readEventsConfig(process.env)), config);
}

start().catch(() => {
  console.error(
    'Event non è partito. Controlla MongoDB, Identity, RabbitMQ e l’archivio delle locandine.',
  );
  process.exitCode = 1;
});
