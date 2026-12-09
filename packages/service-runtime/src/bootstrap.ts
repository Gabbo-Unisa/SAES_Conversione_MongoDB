import 'reflect-metadata';
import { Module, type Type, type DynamicModule } from '@nestjs/common';
import { initializeTelemetry, instrumentFetch } from '@eventflow/telemetry';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response, NextFunction } from 'express';
import type { ServiceConfig } from './config';
import { ApiExceptionFilter, requestContext } from './http';
import { HttpAdmission } from './http-admission';
import { routeIdentityRequests } from './identity-routing';

@Module({})
class RuntimeModule {}

export type ApplicationOptions = {
  rawBody?: boolean;
  httpConcurrency?: number;
  name?: string;
  /** Eseguita prima che Express legga il JSON delle richieste. */
  beforeBodyParser?: (app: NestExpressApplication) => void;
};
@Module({})
class TelemetryModule {}

export async function createApplication(
  rootModule: Type<unknown> | DynamicModule,
  options: ApplicationOptions = {},
) {
  const {
    name = process.env.OTEL_SERVICE_NAME ?? 'service',
    httpConcurrency = Number(process.env.EVENTFLOW_HTTP_CONCURRENCY ?? 64),
    beforeBodyParser,
    ...nestOptions
  } = options;
  const telemetry = initializeTelemetry(name);
  if (telemetry.config.enabled) instrumentFetch();
  const admission = new HttpAdmission(httpConcurrency);
  const app = await NestFactory.create<NestExpressApplication>(
    {
      module: RuntimeModule,
      imports: [
        {
          module: TelemetryModule,
          providers: [
            {
              provide: 'TELEMETRY_LIFECYCLE',
              useValue: { onApplicationShutdown: () => telemetry.shutdown() },
            },
          ],
        },
        rootModule,
      ],
    },
    {
      logger: ['error', 'warn', 'log'],
      ...nestOptions,
    },
  );
  // Gestori che leggono da soli il corpo della richiesta (per esempio Better Auth in Identity).
  beforeBodyParser?.(app);
  // Il limite predefinito di Express (100 KB) non basta a una piantina con 20.000 posti.
  app.useBodyParser('json', { limit: process.env.EVENTFLOW_JSON_BODY_LIMIT ?? '8mb' });
  app.enableShutdownHooks();
  app.use((request: Request, response: Response, next: NextFunction) =>
    requestContext(request, response, next, telemetry),
  );
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalInterceptors(admission);
  return app;
}

export async function startApplication(
  rootModule: Type<unknown> | DynamicModule,
  config: ServiceConfig,
  options: Pick<ApplicationOptions, 'rawBody' | 'beforeBodyParser'> = {},
) {
  routeIdentityRequests();
  const app = await createApplication(rootModule, { ...options, name: config.name });
  await app.listen(config.port, config.host);
  return app;
}
