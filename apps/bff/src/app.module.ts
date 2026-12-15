import { Module, type DynamicModule } from '@nestjs/common';
import { HealthModule, Readiness, probeIdentity, TokenVerifier } from '@eventflow/service-runtime';
import { AuthModule } from './auth/auth.module';
import type { AuthConfig } from './auth/config';
import { EventsController } from './events.controller';
import { IdentityController } from './identity.controller';
import { GatewayStore } from './gateway-store';
import { CoverProxyController, CoverSessionGuard } from './covers.controller';
import { PublicController } from './public.controller';
import { SearchProxy } from './search.controller';
import { OrdersController } from './orders.controller';
import { ReviewsController } from './reviews.controller';
import { PaymentWebhooksController } from './payment-webhooks.controller';
import { CheckInProxy } from './check-in.controller';
import { AUTH_CONFIG } from './auth/config';
import { RealtimeBus } from './realtime/bus';
import { RealtimeHub } from './realtime/hub';
import { StreamQuota } from './realtime/quota';
import { UpdatesAccess } from './realtime/access';
import { UpdatesController } from './realtime/controller';
import { AuthService } from './auth/auth.service';
import { SwaggerController } from './swagger.controller';

@Module({ imports: [HealthModule.forService('bff')] })
export class AppModule {
  static configure(config: AuthConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [AuthModule.configure(config)],
      controllers: [
        SwaggerController,
        IdentityController,
        UpdatesController,
        CoverProxyController,
        PublicController,
        SearchProxy,
        EventsController,
        OrdersController,
        ReviewsController,
        PaymentWebhooksController,
        CheckInProxy,
      ],
      providers: [
        {
          provide: TokenVerifier,
          useFactory: () => new TokenVerifier(config.IDENTITY_ISSUER, 'eventflow-payments'),
        },
        {
          provide: RealtimeBus,
          inject: [AUTH_CONFIG],
          useFactory: (config: AuthConfig) => new RealtimeBus(config),
        },
        {
          provide: UpdatesAccess,
          inject: [AuthService],
          useFactory: (auth: AuthService) => new UpdatesAccess(auth),
        },
        {
          provide: StreamQuota,
          inject: [GatewayStore, AUTH_CONFIG],
          useFactory: (store: GatewayStore, config: AuthConfig) => new StreamQuota(store, config),
        },
        {
          provide: RealtimeHub,
          inject: [AUTH_CONFIG, RealtimeBus, UpdatesAccess, StreamQuota],
          useFactory: (
            config: AuthConfig,
            bus: RealtimeBus,
            access: UpdatesAccess,
            quota: StreamQuota,
          ) => new RealtimeHub(config, bus, access, quota),
        },
        CoverSessionGuard,
        {
          provide: 'BFF_READINESS',
          inject: [Readiness, GatewayStore],
          useFactory: (readiness: Readiness, store: GatewayStore) => {
            readiness.register('mongodb', () => store.ping());
            readiness.register('identity', () => probeIdentity(config.IDENTITY_ISSUER));
            return readiness;
          },
        },
      ],
    };
  }
}
