import 'reflect-metadata';
import { localServicePorts, readServiceConfig, startApplication } from '@eventflow/service-runtime';
import { toNodeHandler } from 'better-auth/node';
import type { Request, Response, NextFunction } from 'express';
import { AppModule, AUTH } from './app.module';
import { IDENTITY_BASE_PATH, type Auth } from './auth';
import { readIdentityConfig } from './config';

const config = readServiceConfig(process.env, {
  name: 'identity',
  port: localServicePorts.identity,
});

async function start() {
  await startApplication(AppModule.configure(readIdentityConfig(process.env)), config, {
    // Better Auth legge da solo il corpo delle richieste: va montato prima del parser JSON.
    beforeBodyParser: (app) => {
      const handle = toNodeHandler(app.get<Auth>(AUTH));
      app.use((request: Request, response: Response, next: NextFunction) => {
        const path = request.originalUrl.split('?')[0] ?? '';
        if (path.startsWith(`${IDENTITY_BASE_PATH}/`)) void handle(request, response);
        else next();
      });
    },
  });
}

start().catch((error: unknown) => {
  console.error('Avvio di Identity non riuscito. Controlla MongoDB e la configurazione.', error);
  process.exitCode = 1;
});
