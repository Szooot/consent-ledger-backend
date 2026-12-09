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
import { retryOnStaleNonce, retryRpcRead } from '../utils/rpc-retry.js';
import { enqueueForWallet } from '../utils/wallet-queue.js';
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

@Injectable()
export class KeyService implements OnApplicationBootstrap {
  private readonly logger = new Logger(KeyService.name);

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

    const key = await this.loadKey(datasetId);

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

    const txHash = await this.logUsage(requestId, {
      datasetId,
      grantee,
      purpose,
      evidenceHash,
    });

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
      const { request } = await retryRpcRead(() =>
        this.publicClient.simulateContract({
          account: this.loggerClient.account,
          address: this.usageLogAddress(),
          abi: UsageLogABI,
          functionName: 'logUsage',
          args: [args.datasetId, args.grantee, args.purpose, args.evidenceHash],
        }),
      );
      hash = await enqueueForWallet(this.loggerClient.account.address, () =>
        retryOnStaleNonce(() => this.loggerClient.writeContract(request)),
      );
    } catch (error) {
      await this.markFailed(requestId);
      throw this.toHttpException(error, 'Failed to log the usage');
    }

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
      return await retryRpcRead(() =>
        this.publicClient.readContract({
          address: this.datasetRegistryAddress(),
          abi: DatasetRegistryABI,
          functionName: 'getDataset',
          args: [datasetId],
        }),
      );
    } catch (error) {
      if (getRevertName(error) === 'DatasetNotFound') {
        throw new NotFoundException('Dataset not found');
      }
      throw this.toHttpException(error, 'Failed to read the dataset');
    }
  }

  private async call<T>(read: () => Promise<T>): Promise<T> {
    try {
      return await retryRpcRead(read);
    } catch (error) {
      throw this.toHttpException(error, 'Failed to read the contract');
    }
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
    if (revertName !== undefined) {
      return new InternalServerErrorException({ message, error: revertName });
    }
    if (error instanceof BaseError) {
      return new BadGatewayException({ message, details: error.shortMessage });
    }
    return new BadGatewayException({ message });
  }

  private async checkLoggerRole() {
    const address = this.loggerClient.account.address;

    try {
      const hasRole = await retryRpcRead(() =>
        this.publicClient.readContract({
          address: this.usageLogAddress(),
          abi: UsageLogABI,
          functionName: 'hasRole',
          args: [LOGGER_ROLE, address],
        }),
      );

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

function getRevertName(error: unknown): string | undefined {
  if (!(error instanceof BaseError)) return undefined;

  const revert = error.walk(
    (cause) => cause instanceof ContractFunctionRevertedError,
  );
  if (!(revert instanceof ContractFunctionRevertedError)) return undefined;

  return revert.data?.errorName ?? revert.reason ?? 'unknown';
}
