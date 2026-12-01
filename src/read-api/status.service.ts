import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueryBuilder, type QueryBuilder } from '../db/index.js';
import { type ConsentLedgerConfig } from '../indexer/index.js';
import { type RunnerStatusResponse } from './read-api.types.js';

@Injectable()
export class StatusService {
  constructor(
    private readonly configService: ConfigService<ConsentLedgerConfig, true>,
    @InjectQueryBuilder() private readonly queryBuilder: QueryBuilder,
  ) {}

  async indexer(): Promise<{
    chainId: number;
    runners: RunnerStatusResponse[];
  }> {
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

    return {
      chainId,
      runners: runs.map((run) => ({
        runner: run.runner,
        version: run.version,
        lastIndexedBlock: run.blockEnd,
        lastRunAt: run.date,
      })),
    };
  }
}
