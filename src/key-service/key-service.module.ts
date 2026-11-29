import { type FactoryProvider, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthModule } from '../auth/index.js';
import { DbModule } from '../db/db.module.js';
import {
  type ConsentLedgerPublicClient,
  ConsentLedgerIndexerModule,
  NODE_CLIENT,
} from '../indexer/index.js';
import {
  KEY_SERVICE_CONFIG,
  KEY_SERVICE_CONFIG_SCHEMA,
  LOGGER_WALLET_CLIENT,
} from './key-service.constants.js';
import { KeyServiceController } from './key-service.controller.js';
import { KeyService } from './key-service.service.js';
import {
  type KeyServiceConfig,
  type LoggerWalletClient,
} from './key-service.types.js';
import {
  createLoggerWalletClient,
  validateKeyServiceConfig,
} from './key-service.utils.js';

const keyServiceConfig: FactoryProvider<KeyServiceConfig> = {
  provide: KEY_SERVICE_CONFIG,
  useFactory: (configService: ConfigService) => {
    const keys = Object.keys(KEY_SERVICE_CONFIG_SCHEMA.shape);
    return validateKeyServiceConfig(
      Object.fromEntries(keys.map((key) => [key, configService.get(key)])),
    );
  },
  inject: [ConfigService],
};

const loggerWalletClient: FactoryProvider<LoggerWalletClient> = {
  provide: LOGGER_WALLET_CLIENT,
  useFactory: (
    config: KeyServiceConfig,
    publicClient: ConsentLedgerPublicClient,
  ) => {
    return createLoggerWalletClient(config.LOGGER_PRIVATE_KEY, publicClient);
  },
  inject: [KEY_SERVICE_CONFIG, NODE_CLIENT],
};

@Module({
  imports: [
    // Provides the RPC client (NODE_CLIENT) and the validated contract addresses.
    ConsentLedgerIndexerModule,
    DbModule,
    // JwtAuthGuard and what it needs.
    AuthModule,
  ],
  controllers: [KeyServiceController],
  providers: [keyServiceConfig, loggerWalletClient, KeyService],
})
export class KeyServiceModule {}
