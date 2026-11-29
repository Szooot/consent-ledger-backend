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
import DatasetRegistryABI from '../abis/dataset-registry.abi.js';
import { categoryFromContractValue } from '../consent-ledger-indexer.utils.js';
import {
  AbstractConsentLedgerIndexerRunner,
  type WithTimestamp,
} from './abstract-consent-ledger-indexer.runner.js';

type EventType = (typeof events)[number];
type DatasetEventInput = InsertObject<DB, 'consent_ledger_dataset_event'>;

type Log = GetLogsReturnType<
  undefined,
  typeof events,
  true,
  bigint,
  bigint
>[number];
type Logs = Log[];
type Changes = WithTimestamp<Log>[];

const events = [
  getAbiItem({ abi: DatasetRegistryABI, name: 'DatasetRegistered' }),
  getAbiItem({ abi: DatasetRegistryABI, name: 'DatasetUpdated' }),
  getAbiItem({ abi: DatasetRegistryABI, name: 'DatasetDeleted' }),
] as const satisfies AbiEvent[];

@Injectable()
export class DatasetRegistryIndexerRunner extends AbstractConsentLedgerIndexerRunner<
  EventType,
  Changes
> {
  public getName(): string {
    return DatasetRegistryIndexerRunner.name;
  }

  protected getVersion(): number {
    return 1;
  }

  protected getEventTypes() {
    return events;
  }

  protected getOriginAddresses(): Address | Address[] | undefined {
    return this.configService.get('DATASET_REGISTRY_CONTRACT_ADDRESS');
  }

  protected async cleanup(tx: TransactionContext): Promise<void> {
    await tx.deleteFrom('consent_ledger_dataset_event').execute();
    await tx.deleteFrom('consent_ledger_dataset').execute();
  }

  protected getChanges(logs: Logs): Promise<Changes> {
    return this.withTimestamps(logs);
  }

  protected async updateDb(
    tx: TransactionContext,
    logs: Changes,
  ): Promise<void> {
    await this.createDatasetEvents(tx, logs);
    await this.updateDatasets(tx, logs);
  }

  private async createDatasetEvents(
    tx: TransactionContext,
    logs: Changes,
  ): Promise<void> {
    const datasetEvents = logs.map<DatasetEventInput>((log) => {
      const base = {
        blockNumber: log.blockNumber.toString(),
        logIndex: log.logIndex,
        transactionHash: log.transactionHash,
        timestamp: log.timestamp,
        datasetId: log.args.datasetId.toString(),
      };

      switch (log.eventName) {
        case 'DatasetRegistered':
          return {
            ...base,
            type: 'Registered',
            owner: log.args.owner,
            category: categoryFromContractValue(log.args.category),
            cidDigest: log.args.cidDigest,
          };
        case 'DatasetUpdated':
          return {
            ...base,
            type: 'Updated',
            cidDigest: log.args.cidDigest,
          };
        case 'DatasetDeleted':
          return { ...base, type: 'Deleted' };
      }
    });

    for (const part of chunk(datasetEvents, 1000)) {
      await tx
        .insertInto('consent_ledger_dataset_event')
        .values(part)
        .execute();
    }
  }

  private async updateDatasets(
    tx: TransactionContext,
    logs: Changes,
  ): Promise<void> {
    for (const log of logs) {
      const datasetId = log.args.datasetId.toString();
      const blockNumber = log.blockNumber.toString();

      switch (log.eventName) {
        case 'DatasetRegistered':
          await tx
            .insertInto('consent_ledger_dataset')
            .values({
              datasetId,
              owner: log.args.owner,
              category: categoryFromContractValue(log.args.category),
              cidDigest: log.args.cidDigest,
              active: true,
              createdAtBlock: blockNumber,
              createdAt: log.timestamp,
              updatedAtBlock: blockNumber,
              updatedAt: log.timestamp,
              createdTransaction: log.transactionHash,
            })
            .execute();
          break;
        case 'DatasetUpdated':
          await tx
            .updateTable('consent_ledger_dataset')
            .set({
              cidDigest: log.args.cidDigest,
              updatedAtBlock: blockNumber,
              updatedAt: log.timestamp,
            })
            .where('datasetId', '=', datasetId)
            .execute();
          break;
        case 'DatasetDeleted':
          await tx
            .updateTable('consent_ledger_dataset')
            .set({
              active: false,
              deletedAtBlock: blockNumber,
              deletedAt: log.timestamp,
              updatedAtBlock: blockNumber,
              updatedAt: log.timestamp,
            })
            .where('datasetId', '=', datasetId)
            .execute();
          // Crypto-shredding: once the key is gone, nobody who hasn't received it
          // yet can decrypt the file on IPFS. Same transaction, so the key goes
          // exactly when the deletion is indexed.
          await tx
            .deleteFrom('dataset_key')
            .where('datasetId', '=', datasetId)
            .execute();
          break;
      }
    }
  }
}
