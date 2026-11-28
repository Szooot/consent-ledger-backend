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
import ConsentManagerABI from '../abis/consent-manager.abi.js';
import {
  getConsentId,
  unixSecondsToTimestamp,
} from '../consent-ledger-indexer.utils.js';
import {
  AbstractConsentLedgerIndexerRunner,
  type WithTimestamp,
} from './abstract-consent-ledger-indexer.runner.js';

type EventType = (typeof events)[number];
type ConsentEventInput = InsertObject<DB, 'consent_ledger_consent_event'>;

type Log = GetLogsReturnType<
  undefined,
  typeof events,
  true,
  bigint,
  bigint
>[number];
type Logs = Log[];
type Change = WithTimestamp<Log> & { consentId: string };
type Changes = Change[];

const events = [
  getAbiItem({ abi: ConsentManagerABI, name: 'ConsentGranted' }),
  getAbiItem({ abi: ConsentManagerABI, name: 'ConsentRevoked' }),
] as const satisfies AbiEvent[];

@Injectable()
export class ConsentManagerIndexerRunner extends AbstractConsentLedgerIndexerRunner<
  EventType,
  Changes
> {
  public getName(): string {
    return ConsentManagerIndexerRunner.name;
  }

  protected getVersion(): number {
    return 1;
  }

  protected getEventTypes() {
    return events;
  }

  protected getOriginAddresses(): Address | Address[] | undefined {
    return this.configService.get('CONSENT_MANAGER_CONTRACT_ADDRESS');
  }

  protected async cleanup(tx: TransactionContext): Promise<void> {
    await tx.deleteFrom('consent_ledger_consent_event').execute();
    await tx.deleteFrom('consent_ledger_consent').execute();
  }

  protected async getChanges(logs: Logs): Promise<Changes> {
    const logsWithTimestamps = await this.withTimestamps(logs);

    return logsWithTimestamps.map((log) => ({
      ...log,
      consentId: getConsentId(
        log.args.datasetId,
        log.args.grantee,
        log.args.purpose,
      ),
    }));
  }

  protected async updateDb(
    tx: TransactionContext,
    changes: Changes,
  ): Promise<void> {
    await this.createConsentEvents(tx, changes);
    await this.updateConsents(tx, changes);
  }

  private async createConsentEvents(
    tx: TransactionContext,
    changes: Changes,
  ): Promise<void> {
    const consentEvents = changes.map<ConsentEventInput>((change) => ({
      blockNumber: change.blockNumber.toString(),
      logIndex: change.logIndex,
      transactionHash: change.transactionHash,
      timestamp: change.timestamp,
      type: change.eventName === 'ConsentGranted' ? 'Granted' : 'Revoked',
      consentId: change.consentId,
      datasetId: change.args.datasetId.toString(),
      grantee: change.args.grantee,
      purpose: change.args.purpose,
      expiresAt:
        change.eventName === 'ConsentGranted'
          ? unixSecondsToTimestamp(change.args.expiresAt)
          : null,
    }));

    for (const part of chunk(consentEvents, 1000)) {
      await tx
        .insertInto('consent_ledger_consent_event')
        .values(part)
        .execute();
    }
  }

  private async updateConsents(
    tx: TransactionContext,
    changes: Changes,
  ): Promise<void> {
    for (const change of changes) {
      const blockNumber = change.blockNumber.toString();

      switch (change.eventName) {
        case 'ConsentGranted': {
          const expiresAt = unixSecondsToTimestamp(change.args.expiresAt);

          await tx
            .insertInto('consent_ledger_consent')
            .values({
              consentId: change.consentId,
              datasetId: change.args.datasetId.toString(),
              grantee: change.args.grantee,
              purpose: change.args.purpose,
              expiresAt,
              grantedAtBlock: blockNumber,
              grantedAt: change.timestamp,
              revokedAtBlock: null,
              revokedAt: null,
              grantsCount: 1,
            })
            .onConflict((oc) =>
              oc.column('consentId').doUpdateSet((eb) => ({
                expiresAt,
                grantedAtBlock: blockNumber,
                grantedAt: change.timestamp,
                revokedAtBlock: null,
                revokedAt: null,
                grantsCount: eb('consent_ledger_consent.grantsCount', '+', 1),
              })),
            )
            .execute();
          break;
        }
        case 'ConsentRevoked':
          await tx
            .updateTable('consent_ledger_consent')
            .set({
              revokedAtBlock: blockNumber,
              revokedAt: change.timestamp,
            })
            .where('consentId', '=', change.consentId)
            .execute();
          break;
      }
    }
  }
}
