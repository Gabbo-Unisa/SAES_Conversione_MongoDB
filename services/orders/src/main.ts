import 'reflect-metadata';
import { localServicePorts, readServiceConfig, startApplication } from '@eventflow/service-runtime';
import { AppModule } from './app.module';
import { readOrdersConfig } from './config';

const config = readServiceConfig(process.env, { name: 'orders', port: localServicePorts.orders });

async function start() {
  await startApplication(AppModule.configure(readOrdersConfig(process.env)), config);
}

start().catch(() => {
  console.error('Order non è partito. Controlla MongoDB, Identity, RabbitMQ e i suoi segreti.');
  process.exitCode = 1;
});
