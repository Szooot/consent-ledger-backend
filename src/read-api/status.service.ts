import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueryBuilder, type QueryBuilder } from '../db/index.js';
import {
  type ConsentLedgerConfig,
  type ConsentLedgerPublicClient,
  NODE_CLIENT,
} from '../indexer/index.js';
import { type IndexerStatusResponse } from './read-api.types.js';

@Injectable()
export class StatusService {
  private readonly logger = new Logger(StatusService.name);

  constructor(
    private readonly configService: ConfigService<ConsentLedgerConfig, true>,
    @InjectQueryBuilder() private readonly queryBuilder: QueryBuilder,
    @Inject(NODE_CLIENT)
    private readonly publicClient: ConsentLedgerPublicClient,
  ) {}

  async indexer(): Promise<IndexerStatusResponse> {
    const chainId = this.configService.get('CONSENT_LEDGER_CHAIN_ID', {
      infer: true,
    });

    const runs = await this.queryBuilder
      .selectFrom('consent_ledger_indexer_run')
      .distinctOn('runner')
      .select(['runner', 'version', 'blockEnd', 'date'])
      .where('chainId', '=', chainId.toString())
      .orderBy('runner')
      .orderBy('date', 'desc')
      .execute();

    const chain = await this.readChain(runs.map((run) => BigInt(run.blockEnd)));

    return {
      chainId,
      chain: chain && {
        latestBlock: chain.latest.number.toString(),
        latestBlockAt: toDate(chain.latest.timestamp),
        finalizedBlock: chain.finalized.number.toString(),
        finalizedBlockAt: toDate(chain.finalized.timestamp),
      },
      runners: runs.map((run) => {
        const lastIndexedBlock = BigInt(run.blockEnd);
        const indexedAt = chain?.timestamps.get(lastIndexedBlock);

        return {
          runner: run.runner,
          version: run.version,
          lastIndexedBlock: run.blockEnd,
          lastRunAt: run.date,
          blocksBehind: chain
            ? (chain.latest.number - lastIndexedBlock).toString()
            : null,
          secondsBehind:
            chain && indexedAt !== undefined
              ? Number(chain.latest.timestamp - indexedAt)
              : null,
        };
      }),
    };
  }

  private async readChain(indexedBlocks: bigint[]) {
    try {
      const [latest, finalized, ...indexed] = await Promise.all([
        this.publicClient.getBlock({ blockTag: 'latest' }),
        this.publicClient.getBlock({ blockTag: 'finalized' }),
        ...[...new Set(indexedBlocks)].map((blockNumber) =>
          this.publicClient.getBlock({ blockNumber }),
        ),
      ]);

      return {
        latest,
        finalized,
        timestamps: new Map(
          indexed.map((block) => [block.number, block.timestamp]),
        ),
      };
    } catch (error) {
      this.logger.warn(`Could not read the chain head: ${String(error)}`);
      return null;
    }
  }
}

function toDate(seconds: bigint): Date {
  return new Date(Number(seconds) * 1000);
}
