import { randomUUID } from 'node:crypto';
import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  GatewayTimeoutException,
  type HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type Address,
  BaseError,
  ContractFunctionRevertedError,
  type Hex,
  keccak256,
  stringToBytes,
  WaitForTransactionReceiptTimeoutError,
} from 'viem';
import { InjectQueryBuilder, type QueryBuilder } from '../db/index.js';
import ConsentManagerABI from '../indexer/abis/consent-manager.abi.js';
import DatasetRegistryABI from '../indexer/abis/dataset-registry.abi.js';
import UsageLogABI from '../indexer/abis/usage-log.abi.js';
import {
  type ConsentLedgerConfig,
  type ConsentLedgerPublicClient,
  NODE_CLIENT,
} from '../indexer/index.js';
import {
  KEY_SERVICE_CONFIG,
  LOGGER_WALLET_CLIENT,
  RECEIPT_TIMEOUT_MS,
} from './key-service.constants.js';
import {
  type AccessRequest,
  type StoreKeyRequest,
} from './key-service.schemas.js';
import {
  type AccessResult,
  type KeyServiceConfig,
  type LoggerWalletClient,
  type StoreKeyResult,
} from './key-service.types.js';
import { decryptDatasetKey, encryptDatasetKey } from './key-service.utils.js';

const LOGGER_ROLE = keccak256(stringToBytes('LOGGER_ROLE'));

// Holds the AES keys of datasets and releases one only while the chain says the
// consent is valid, always leaving a trace in UsageLog first.
@Injectable()
export class KeyService implements OnApplicationBootstrap {
  private readonly logger = new Logger(KeyService.name);
  // Same idea as in the relayer: one logUsage transaction sent at a time, so two
  // sends never race for the logger wallet's nonce.
  private sendQueue: Promise<unknown> = Promise.resolve();

  constructor(
    @Inject(KEY_SERVICE_CONFIG) private readonly config: KeyServiceConfig,
    private readonly configService: ConfigService<ConsentLedgerConfig, true>,
    @Inject(NODE_CLIENT)
    private readonly publicClient: ConsentLedgerPublicClient,
    @Inject(LOGGER_WALLET_CLIENT)
    private readonly loggerClient: LoggerWalletClient,
    @InjectQueryBuilder() private readonly queryBuilder: QueryBuilder,
  ) {}

  onApplicationBootstrap() {
    void this.checkLoggerRole();
  }

  async storeKey(
    owner: Address,
    { datasetId, key }: StoreKeyRequest,
  ): Promise<StoreKeyResult> {
    const dataset = await this.readDataset(datasetId);

    if (dataset.owner.toLowerCase() !== owner.toLowerCase()) {
      throw new ForbiddenException('Only the dataset owner can store its key');
    }
    if (!dataset.active) {
      throw new ConflictException('The dataset was deleted');
    }

    const encrypted = encryptDatasetKey(this.config.MASTER_KEY, datasetId, key);

    // A new key (after a file update) replaces the old one.
    await this.queryBuilder
      .insertInto('dataset_key')
      .values({ datasetId: datasetId.toString(), ...encrypted })
      .onConflict((oc) =>
        oc
          .column('datasetId')
          .doUpdateSet({ ...encrypted, updatedAt: new Date() }),
      )
      .execute();

    return { datasetId: datasetId.toString() };
  }

  async requestAccess(
    grantee: Address,
    { datasetId, purpose }: AccessRequest,
  ): Promise<AccessResult> {
    // 1. The decision comes from the contract, never from the indexer's tables.
    const hasConsent = await this.call(() =>
      this.publicClient.readContract({
        address: this.consentManagerAddress(),
        abi: ConsentManagerABI,
        functionName: 'hasValidConsent',
        args: [datasetId, grantee, purpose],
      }),
    );
    if (!hasConsent) {
      throw new ForbiddenException(
        'No valid consent for this dataset and purpose',
      );
    }

    // 2. The key must exist and decrypt before anything is logged on-chain, so a
    // usage is never recorded for a key that can't be released.
    const key = await this.loadKey(datasetId);

    // 3. The request gets an id; its hash is the evidence recorded on-chain.
    const requestId = randomUUID();
    const evidenceHash = keccak256(stringToBytes(requestId));
    await this.queryBuilder
      .insertInto('access_request')
      .values({
        id: requestId,
        datasetId: datasetId.toString(),
        grantee,
        purpose,
        evidenceHash,
      })
      .execute();

    // 4. UsageLog.logUsage checks the consent again on-chain, so a consent revoked
    // in the meantime still blocks the release.
    const txHash = await this.logUsage(requestId, {
      datasetId,
      grantee,
      purpose,
      evidenceHash,
    });

    // 5. Only now, with the usage on record, the key is returned.
    await this.queryBuilder
      .updateTable('access_request')
      .set({ status: 'Released', completedAt: new Date() })
      .where('id', '=', requestId)
      .execute();

    return { requestId, evidenceHash, txHash, key };
  }

  private async logUsage(
    requestId: string,
    args: {
      datasetId: bigint;
      grantee: Address;
      purpose: Hex;
      evidenceHash: Hex;
    },
  ): Promise<Hex> {
    let hash: Hex;
    try {
      const { request } = await this.publicClient.simulateContract({
        account: this.loggerClient.account,
        address: this.usageLogAddress(),
        abi: UsageLogABI,
        functionName: 'logUsage',
        args: [args.datasetId, args.grantee, args.purpose, args.evidenceHash],
      });
      hash = await this.enqueue(() => this.loggerClient.writeContract(request));
    } catch (error) {
      await this.markFailed(requestId);
      throw this.toHttpException(error, 'Failed to log the usage');
    }

    // Saved right away: from now on the transaction may land on-chain even if
    // waiting for it fails.
    await this.queryBuilder
      .updateTable('access_request')
      .set({ txHash: hash })
      .where('id', '=', requestId)
      .execute();
    this.logger.log(`Sent logUsage ${hash} for request ${requestId}`);

    let status: 'success' | 'reverted';
    try {
      ({ status } = await this.publicClient.waitForTransactionReceipt({
        hash,
        timeout: RECEIPT_TIMEOUT_MS,
      }));
    } catch (error) {
      // The request stays Pending: the usage may still be recorded, but the key
      // isn't released without a confirmed trace.
      if (error instanceof WaitForTransactionReceiptTimeoutError) {
        throw new GatewayTimeoutException({
          message: 'Usage log sent but not included in a block yet',
          requestId,
          txHash: hash,
        });
      }
      throw new BadGatewayException({
        message: 'Failed to fetch the transaction receipt',
        requestId,
        txHash: hash,
      });
    }

    if (status !== 'success') {
      await this.markFailed(requestId);
      throw new ConflictException({
        message:
          'logUsage reverted on-chain; the consent may have been revoked in the meantime',
        requestId,
        txHash: hash,
      });
    }

    return hash;
  }

  private async loadKey(datasetId: bigint): Promise<Hex> {
    const row = await this.queryBuilder
      .selectFrom('dataset_key')
      .select(['ciphertext', 'iv', 'authTag'])
      .where('datasetId', '=', datasetId.toString())
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException('No key stored for this dataset');
    }

    try {
      return decryptDatasetKey(this.config.MASTER_KEY, datasetId, row);
    } catch {
      throw new InternalServerErrorException(
        'Stored key could not be decrypted',
      );
    }
  }

  private async readDataset(datasetId: bigint) {
    try {
      return await this.publicClient.readContract({
        address: this.datasetRegistryAddress(),
        abi: DatasetRegistryABI,
        functionName: 'getDataset',
        args: [datasetId],
      });
    } catch (error) {
      if (getRevertName(error) === 'DatasetNotFound') {
        throw new NotFoundException('Dataset not found');
      }
      throw this.toHttpException(error, 'Failed to read the dataset');
    }
  }

  private async call<T>(read: () => Promise<T>): Promise<T> {
    try {
      return await read();
    } catch (error) {
      throw this.toHttpException(error, 'Failed to read the contract');
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.sendQueue.then(task);
    this.sendQueue = result.catch(() => undefined);
    return result;
  }

  private async markFailed(requestId: string) {
    await this.queryBuilder
      .updateTable('access_request')
      .set({ status: 'Failed', completedAt: new Date() })
      .where('id', '=', requestId)
      .execute();
  }

  private toHttpException(error: unknown, message: string): HttpException {
    const revertName = getRevertName(error);

    if (revertName === 'NoValidConsent') {
      return new ForbiddenException(
        'No valid consent for this dataset and purpose',
      );
    }
    // Any other revert (e.g. the logger lost LOGGER_ROLE) is our misconfiguration.
    if (revertName !== undefined) {
      return new InternalServerErrorException({ message, error: revertName });
    }
    if (error instanceof BaseError) {
      return new BadGatewayException({ message, details: error.shortMessage });
    }
    return new BadGatewayException({ message });
  }

  // Every release would fail without the role, so it's better to see it at startup.
  private async checkLoggerRole() {
    const address = this.loggerClient.account.address;

    try {
      const hasRole = await this.publicClient.readContract({
        address: this.usageLogAddress(),
        abi: UsageLogABI,
        functionName: 'hasRole',
        args: [LOGGER_ROLE, address],
      });

      if (hasRole) {
        this.logger.log(`Logging usages from ${address}`);
      } else {
        this.logger.warn(
          `${address} has no LOGGER_ROLE in UsageLog; key releases will fail`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Could not check LOGGER_ROLE of ${address}: ${String(error)}`,
      );
    }
  }

  private datasetRegistryAddress() {
    return this.configService.get('DATASET_REGISTRY_CONTRACT_ADDRESS', {
      infer: true,
    });
  }

  private consentManagerAddress() {
    return this.configService.get('CONSENT_MANAGER_CONTRACT_ADDRESS', {
      infer: true,
    });
  }

  private usageLogAddress() {
    return this.configService.get('USAGE_LOG_CONTRACT_ADDRESS', {
      infer: true,
    });
  }
}

// Name of the contract error, e.g. "NoValidConsent", if the call reverted.
function getRevertName(error: unknown): string | undefined {
  if (!(error instanceof BaseError)) return undefined;

  const revert = error.walk(
    (cause) => cause instanceof ContractFunctionRevertedError,
  );
  if (!(revert instanceof ContractFunctionRevertedError)) return undefined;

  return revert.data?.errorName ?? revert.reason ?? 'unknown';
}
