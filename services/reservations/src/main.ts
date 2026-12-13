import 'reflect-metadata';
import { localServicePorts, readServiceConfig, startApplication } from '@eventflow/service-runtime';
import { AppModule } from './app.module';
import { readReservationsConfig } from './config';

const config = readServiceConfig(process.env, {
  name: 'reservations',
  port: localServicePorts.reservations,
});

async function start() {
  await startApplication(AppModule.configure(readReservationsConfig(process.env)), config);
}

start().catch(() => {
  console.error('Reservation non è partito. Controlla MongoDB, Identity e RabbitMQ.');
  process.exitCode = 1;
});
