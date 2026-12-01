import { type FactoryProvider, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { DbModule } from '../db/db.module.js';
import { ConsentLedgerIndexerModule } from '../indexer/index.js';
import { AUTH_CONFIG, AUTH_CONFIG_SCHEMA } from './auth.constants.js';
import { AuthController } from './auth.controller.js';
import { JwtAuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { type AuthConfig } from './auth.types.js';
import { validateAuthConfig } from './auth.utils.js';

const authConfig: FactoryProvider<AuthConfig> = {
  provide: AUTH_CONFIG,
  useFactory: (configService: ConfigService) => {
    const keys = Object.keys(AUTH_CONFIG_SCHEMA.shape);
    return validateAuthConfig(
      Object.fromEntries(keys.map((key) => [key, configService.get(key)])),
    );
  },
  inject: [ConfigService],
};

@Module({
  imports: [
    ConfigModule,
    ConsentLedgerIndexerModule,
    DbModule,
    JwtModule.register({}),
  ],
  controllers: [AuthController],
  providers: [authConfig, AuthService, JwtAuthGuard],
  exports: [AUTH_CONFIG, JwtModule, JwtAuthGuard],
})
export class AuthModule {}
