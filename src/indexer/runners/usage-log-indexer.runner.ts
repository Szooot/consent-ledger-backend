import { Injectable } from '@nestjs/common';
import { type InsertObject } from 'kysely';
import { chunk } from 'lodash-es';
import {
  type AbiEvent,
  type Address,
  getAbiItem,
  type GetLogsReturnType,
} from 'viem';
import { type DB, type TransactionContext } from '../../db/index.js';
import UsageLogABI from '../abis/usage-log.abi.js';
import { getConsentId } from '../consent-ledger-indexer.utils.js';
import { AbstractConsentLedgerIndexerRunner } from './abstract-consent-ledger-indexer.runner.js';

type EventType = (typeof events)[number];
type UsageInput = InsertObject<DB, 'consent_ledger_usage'>;

type Log = GetLogsReturnType<
  undefined,
  typeof events,
  true,
  bigint,
  bigint
>[number];
type Logs = Log[];

const events = [
  getAbiItem({ abi: UsageLogABI, name: 'DataUsed' }),
] as const satisfies AbiEvent[];

@Injectable()
export class UsageLogIndexerRunner extends AbstractConsentLedgerIndexerRunner<
  EventType,
  UsageInput[]
> {
  public getName(): string {
    return UsageLogIndexerRunner.name;
  }

  protected getVersion(): number {
    return 1;
  }

  protected getEventTypes() {
    return events;
  }

  protected getOriginAddresses(): Address | Address[] | undefined {
    return this.configService.get('USAGE_LOG_CONTRACT_ADDRESS');
  }

  protected async cleanup(tx: TransactionContext): Promise<void> {
    await tx.deleteFrom('consent_ledger_usage').execute();
  }

  protected async getChanges(logs: Logs): Promise<UsageInput[]> {
    const logsWithTimestamps = await this.withTimestamps(logs);

    return logsWithTimestamps.map<UsageInput>((log) => ({
      blockNumber: log.blockNumber.toString(),
      logIndex: log.logIndex,
      transactionHash: log.transactionHash,
      timestamp: log.timestamp,
      consentId: getConsentId(
        log.args.datasetId,
        log.args.grantee,
        log.args.purpose,
      ),
      datasetId: log.args.datasetId.toString(),
      grantee: log.args.grantee,
      purpose: log.args.purpose,
      evidenceHash: log.args.evidenceHash,
    }));
  }

  protected async updateDb(
    tx: TransactionContext,
    usages: UsageInput[],
  ): Promise<void> {
    for (const part of chunk(usages, 1000)) {
      await tx.insertInto('consent_ledger_usage').values(part).execute();
    }
  }
}
