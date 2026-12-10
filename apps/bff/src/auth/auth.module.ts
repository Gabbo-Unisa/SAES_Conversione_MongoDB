import { Module, type DynamicModule } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GatewayStore } from '../gateway-store';
import { IdentityClient } from './identity-client';
import { AUTH_CONFIG, type AuthConfig } from './config';

@Module({})
export class AuthModule {
  static configure(config: AuthConfig): DynamicModule {
    return {
      module: AuthModule,
      controllers: [AuthController],
      providers: [
        { provide: AUTH_CONFIG, useValue: config },
        { provide: GatewayStore, useFactory: () => new GatewayStore(config) },
        { provide: IdentityClient, useFactory: () => new IdentityClient(config) },
        {
          provide: AuthService,
          useFactory: (store: GatewayStore, identity: IdentityClient) =>
            new AuthService(config, store, identity),
          inject: [GatewayStore, IdentityClient],
        },
      ],
      exports: [AuthService, GatewayStore, AUTH_CONFIG],
    };
  }
}
