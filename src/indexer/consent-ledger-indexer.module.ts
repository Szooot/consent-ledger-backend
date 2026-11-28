import { FactoryProvider, Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DiscoveryModule, DiscoveryService } from '@nestjs/core';
import { DbModule } from '../db/db.module.js';
import { NODE_CLIENT } from './consent-ledger-indexer.constants.js';
import {
  type ConsentLedgerConfig,
  type ConsentLedgerPublicClient,
} from './consent-ledger-indexer.types.js';
import {
  createClientForChainOrThrow,
  validateConsentLedgerConfig,
} from './consent-ledger-indexer.utils.js';
import { AbstractConsentLedgerIndexerRunner } from './runners/abstract-consent-ledger-indexer.runner.js';
import { ConsentManagerIndexerRunner } from './runners/consent-manager-indexer.runner.js';
import { DatasetRegistryIndexerRunner } from './runners/dataset-registry-indexer.runner.js';
import { UsageLogIndexerRunner } from './runners/usage-log-indexer.runner.js';

const nodeClient: FactoryProvider<ConsentLedgerPublicClient> = {
  provide: NODE_CLIENT,
  useFactory: (configService: ConfigService<ConsentLedgerConfig, true>) => {
    return createClientForChainOrThrow({
      chainId: configService.get('CONSENT_LEDGER_CHAIN_ID'),
      rpcUrl: configService.get('CONSENT_LEDGER_RPC_URL'),
      authToken: configService.get('CONSENT_LEDGER_RPC_AUTH_TOKEN'),
    });
  },
  inject: [ConfigService],
};

@Module({
  imports: [
    ConfigModule.forRoot({
      validate: validateConsentLedgerConfig,
    }),
    DiscoveryModule,
    DbModule,
  ],
  providers: [
    DatasetRegistryIndexerRunner,
    ConsentManagerIndexerRunner,
    UsageLogIndexerRunner,
    nodeClient,
  ],
  exports: [nodeClient],
})
export class ConsentLedgerIndexerModule implements OnModuleInit {
  constructor(private readonly discoveryService: DiscoveryService) {}

  onModuleInit() {
    const providers = this.discoveryService.getProviders();
    const indexerRunnersDuplicateNames = providers
      .map((provider) => {
        return provider.instance;
      })
      .filter(
        (
          providerInstance,
        ): providerInstance is AbstractConsentLedgerIndexerRunner => {
          return providerInstance instanceof AbstractConsentLedgerIndexerRunner;
        },
      )
      .map((providerInstance) => providerInstance.getName())
      .filter((name, index, names) => {
        return names.indexOf(name) !== index;
      });

    if (indexerRunnersDuplicateNames.length > 0) {
      throw new TypeError(
        `Multiple Consent Ledger indexer runners with same names found: ${indexerRunnersDuplicateNames.join(', ')}`,
      );
    }
  }
}
