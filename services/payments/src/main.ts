import 'reflect-metadata';
import { localServicePorts, readServiceConfig, startApplication } from '@eventflow/service-runtime';
import { AppModule } from './app.module';
import { readPaymentsConfig } from './config';

const config = readServiceConfig(process.env, {
  name: 'payments',
  port: localServicePorts.payments,
});

async function start() {
  // rawBody: la firma delle notifiche di Stripe si controlla sul testo originale della richiesta.
  await startApplication(AppModule.configure(readPaymentsConfig(process.env)), config, {
    rawBody: true,
  });
}

start().catch(() => {
  console.error(
    'Payment non è partito. Controlla MongoDB, Identity, RabbitMQ e le chiavi del provider.',
  );
  process.exitCode = 1;
});
