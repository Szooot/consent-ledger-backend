import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression, SchedulerRegistry } from '@nestjs/schedule';
import { chunk, uniq } from 'lodash-es';
import { DateTime } from 'luxon';
import {
  type AbiEvent,
  type Address,
  type GetLogsReturnType,
  type Log,
  TimeoutError,
} from 'viem';
import {
  InjectQueryBuilder,
  type QueryBuilder,
  type TransactionContext,
} from '../../db/index.js';
import { compareNullableNumber, maxBigInt } from '../../utils/utils.js';
import { NODE_CLIENT } from '../consent-ledger-indexer.constants.js';
import {
  type ConsentLedgerConfig,
  type ConsentLedgerPublicClient,
} from '../consent-ledger-indexer.types.js';

export type LogsForEvents<EventType extends AbiEvent> = GetLogsReturnType<
  undefined,
  EventType[],
  true,
  bigint,
  bigint
>;

export type WithTimestamp<T> = T & { timestamp: Date };

@Injectable()
export abstract class AbstractConsentLedgerIndexerRunner<
  EventType extends AbiEvent = AbiEvent,
  Changes = LogsForEvents<EventType>,
> implements OnApplicationBootstrap {
  public abstract getName(): string;

  protected abstract getVersion(): number;

  protected abstract getEventTypes(): EventType[];

  protected abstract getOriginAddresses(): Address | Address[] | undefined;

  protected abstract cleanup(tx: TransactionContext): Promise<void>;

  protected abstract getChanges(
    logs: LogsForEvents<EventType>,
  ): Changes | Promise<Changes>;

  protected abstract updateDb(
    tx: TransactionContext,
    changes: Changes,
  ): Promise<void>;

  protected logger: Logger;
  private isRunning: boolean = false;

  constructor(
    protected readonly configService: ConfigService<ConsentLedgerConfig, true>,
    protected readonly schedulerRegistry: SchedulerRegistry,
    @InjectQueryBuilder() protected readonly queryBuilder: QueryBuilder,
    @Inject(NODE_CLIENT)
    protected readonly nodeClient: ConsentLedgerPublicClient,
  ) {
    this.logger = new Logger(this.getName());
  }

  public onApplicationBootstrap() {
    void this.index();
  }

  @Cron(CronExpression.EVERY_MINUTE)
  public async index() {
    if (this.isRunning) {
      this.logger.log('Indexing already in progress, skipping execution');
      return;
    }

    const retryTimeoutName = this.getName() + '_retry_timeout';

    if (this.schedulerRegistry.doesExist('timeout', retryTimeoutName)) {
      this.logger.log('Clearing retry timeout.');
      this.schedulerRegistry.deleteTimeout(retryTimeoutName);
    }

    this.logger.log('Starting indexing');

    try {
      this.isRunning = true;
      await this.execute();
    } catch (error) {
      const retryTimeoutMs = this.getRetryTimeoutMs();
      const retryTimeoutString =
        retryTimeoutMs % 1000 === 0
          ? retryTimeoutMs / 1000 + ' seconds'
          : retryTimeoutMs + 'ms';

      this.logger.error(error);
      this.logger.log(
        `Error occured during indexing. Retrying in ${retryTimeoutString}.`,
      );

      const timeout = setTimeout(this.index.bind(this), retryTimeoutMs);

      this.schedulerRegistry.addTimeout(retryTimeoutName, timeout);
    } finally {
      this.isRunning = false;
    }
  }

  public async execute() {
    let keepRunning = true;

    while (keepRunning) {
      keepRunning = await this.executeBatchWithTimeoutRetries(
        this.getBatchBlockSize(),
      );
    }
  }

  protected getOriginBlock(): bigint {
    return this.configService.get('CONSENT_LEDGER_ORIGIN_BLOCK', {
      infer: true,
    });
  }

  protected getBatchBlockSize(): bigint {
    return this.configService.get('CONSENT_LEDGER_BATCH_BLOCK_SIZE', {
      infer: true,
    });
  }

  protected getRetryTimeoutMs(): number {
    return 60000;
  }

  protected async withTimestamps<T extends Log<bigint, number, false>>(
    logs: T[],
  ): Promise<WithTimestamp<T>[]> {
    const missingBlockNumbers = uniq(
      logs
        .filter((log) => log.blockTimestamp == null)
        .map((log) => log.blockNumber),
    );
    const timestamps = new Map<bigint, bigint>();

    for (const part of chunk(missingBlockNumbers, 10)) {
      const blocks = await Promise.all(
        part.map((blockNumber) => this.nodeClient.getBlock({ blockNumber })),
      );

      for (const block of blocks) {
        timestamps.set(block.number, block.timestamp);
      }
    }

    return logs.map((log) => {
      const timestamp = log.blockTimestamp ?? timestamps.get(log.blockNumber);

      if (timestamp === undefined) {
        throw new Error(
          `Missing timestamp for block ${log.blockNumber.toString()}`,
        );
      }

      return {
        ...log,
        timestamp: new Date(Number(timestamp) * 1000),
      };
    });
  }

  private async executeBatchWithTimeoutRetries(
    batchBlockSize: bigint,
  ): Promise<boolean> {
    try {
      return await this.executeBatch(batchBlockSize);
    } catch (error) {
      if (!(error instanceof TimeoutError)) {
        throw error;
      }

      const nextBatchBlockSize = batchBlockSize / 2n;

      if (nextBatchBlockSize < 1n) {
        throw error;
      }

      this.logger.warn(
        `Request timed out. Retrying with batch size of ${nextBatchBlockSize.toString()} blocks.`,
      );

      return this.executeBatchWithTimeoutRetries(nextBatchBlockSize);
    }
  }

  private async executeBatch(batchBlockSize: bigint): Promise<boolean> {
    const startDate = DateTime.now().toUTC();
    const chainId = BigInt(this.configService.get('CONSENT_LEDGER_CHAIN_ID'));
    const runner = this.getName();
    const version = this.getVersion();
    const lastRun = await this.queryBuilder
      .selectFrom('consent_ledger_indexer_run')
      .selectAll()
      .where('chainId', '=', chainId.toString())
      .where('runner', '=', runner)
      .where('version', '=', version)
      .orderBy('date', 'desc')
      .executeTakeFirst();

    const versionChanged = !lastRun;
    const fromBlock = versionChanged
      ? this.getOriginBlock()
      : BigInt(lastRun.blockEnd) + 1n;

    const finalizedHeightMaxDifference = this.configService.get(
      'FINALIZED_HEIGHT_MAX_DIFFERENCE',
      { infer: true },
    );
    const [currentHeight, finalizedHeight] = await Promise.all([
      this.nodeClient.getBlockNumber({ cacheTime: 0 }),
      this.nodeClient
        .getBlock({ blockTag: 'finalized' })
        .then((block) => block.number),
    ]);

    const maxToBlock =
      typeof finalizedHeightMaxDifference === 'bigint'
        ? maxBigInt(
            finalizedHeight,
            currentHeight - finalizedHeightMaxDifference,
          )
        : finalizedHeight;

    if (fromBlock > maxToBlock) {
      this.logger.log('Nothing to index.');
      return false;
    }

    const blockDifference = maxToBlock - fromBlock;
    const toBlock =
      blockDifference >= batchBlockSize
        ? fromBlock + batchBlockSize - 1n
        : maxToBlock;

    this.logger.log(
      `Fetching logs in block range [${fromBlock.toString()}-${toBlock.toString()}]`,
    );

    const logs = await this.nodeClient.getLogs({
      address: this.getOriginAddresses(),
      events: this.getEventTypes(),
      fromBlock: fromBlock,
      toBlock: toBlock,
      strict: true,
    });

    this.logger.log(`Found ${logs.length} matching logs`);

    const logsSorted = this.sortLogs(logs);

    const changes = await this.getChanges(logsSorted);

    await this.queryBuilder.transaction().execute(async (tx) => {
      if (versionChanged) {
        await this.cleanup(tx);
      }

      await this.updateDb(tx, changes);

      await tx
        .insertInto('consent_ledger_indexer_run')
        .values({
          date: startDate.toISO(),
          chainId: chainId.toString(),
          runner: runner,
          version: version,
          blockStart: fromBlock.toString(),
          blockEnd: toBlock.toString(),
          eventsCount: logs.length,
        })
        .execute();
    });

    const keepRunning = toBlock < maxToBlock;

    this.logger.log(
      keepRunning
        ? `Indexed ${logs.length} logs up to block ${toBlock.toString()}. Scheduling another run.`
        : `Finished indexing ${logs.length} logs up to block ${toBlock.toString()}.`,
    );

    return keepRunning;
  }

  private sortLogs<T extends Log>(logs: T[]): T[] {
    return [...logs].sort((a, b) => {
      const blockOrder = compareNullableNumber(
        a.blockNumber,
        b.blockNumber,
        'asc',
      );
      if (blockOrder !== 0) return blockOrder;

      const transactionOrder = compareNullableNumber(
        a.transactionIndex,
        b.transactionIndex,
        'asc',
      );
      if (transactionOrder !== 0) return transactionOrder;

      return compareNullableNumber(a.logIndex, b.logIndex, 'asc');
    });
  }
}
