import { type FactoryProvider, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { DbModule } from '../db/db.module.js';
import {
  type ConsentLedgerPublicClient,
  ConsentLedgerIndexerModule,
  NODE_CLIENT,
} from '../indexer/index.js';
import {
  RATE_LIMIT_PER_IP,
  RATE_LIMIT_PER_SIGNER,
  RATE_LIMIT_TTL_MS,
  RELAYER_CONFIG,
  RELAYER_CONFIG_SCHEMA,
  RELAYER_WALLET_CLIENT,
} from './relayer.constants.js';
import { RelayerController } from './relayer.controller.js';
import { RelayerService } from './relayer.service.js';
import {
  type RelayerConfig,
  type RelayerWalletClient,
} from './relayer.types.js';
import {
  createRelayerWalletClient,
  validateRelayerConfig,
} from './relayer.utils.js';

// Validated here rather than with a second ConfigModule.forRoot({ validate }):
// validated values are kept in one place shared by all forRoot calls, so a second
// one would replace the indexer's (e.g. its bigint block numbers).
const relayerConfig: FactoryProvider<RelayerConfig> = {
  provide: RELAYER_CONFIG,
  useFactory: (configService: ConfigService) => {
    const keys = Object.keys(RELAYER_CONFIG_SCHEMA.shape);
    return validateRelayerConfig(
      Object.fromEntries(keys.map((key) => [key, configService.get(key)])),
    );
  },
  inject: [ConfigService],
};

const relayerWalletClient: FactoryProvider<RelayerWalletClient> = {
  provide: RELAYER_WALLET_CLIENT,
  useFactory: (
    config: RelayerConfig,
    publicClient: ConsentLedgerPublicClient,
  ) => {
    return createRelayerWalletClient(config.RELAYER_PRIVATE_KEY, publicClient);
  },
  inject: [RELAYER_CONFIG, NODE_CLIENT],
};

// Rate limit key for the signer: the owner on /relay/register, the dataset id on the
// other endpoints. Guards run before validation, so the body is still raw here.
function getSignerTracker(req: Record<string, any>): string {
  const body = (req.body ?? {}) as Record<string, unknown>;

  if (typeof body.owner === 'string') {
    return `owner:${body.owner.toLowerCase()}`;
  }
  if (
    typeof body.datasetId === 'string' ||
    typeof body.datasetId === 'number'
  ) {
    return `dataset:${body.datasetId}`;
  }

  return `ip:${req.ip}`;
}

@Module({
  imports: [
    // Provides the RPC client (NODE_CLIENT) and the validated contract addresses.
    ConsentLedgerIndexerModule,
    DbModule,
    ThrottlerModule.forRoot({
      throttlers: [
        { name: 'ip', ttl: RATE_LIMIT_TTL_MS, limit: RATE_LIMIT_PER_IP },
        {
          name: 'signer',
          ttl: RATE_LIMIT_TTL_MS,
          limit: RATE_LIMIT_PER_SIGNER,
          getTracker: getSignerTracker,
        },
      ],
    }),
  ],
  controllers: [RelayerController],
  providers: [relayerConfig, relayerWalletClient, RelayerService],
})
export class RelayerModule {}
