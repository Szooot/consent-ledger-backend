import {
  BadGatewayException,
  ConflictException,
  GatewayTimeoutException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type Hex,
  parseEventLogs,
  type TransactionReceipt,
  WaitForTransactionReceiptTimeoutError,
} from 'viem';
import { InjectQueryBuilder, type QueryBuilder } from '../db/index.js';
import ConsentManagerABI from '../indexer/abis/consent-manager.abi.js';
import DatasetRegistryABI from '../indexer/abis/dataset-registry.abi.js';
import { getConsentId } from '../indexer/consent-ledger-indexer.utils.js';
import {
  type ConsentLedgerConfig,
  type ConsentLedgerPublicClient,
  NODE_CLIENT,
} from '../indexer/index.js';
import {
  RECEIPT_TIMEOUT_MS,
  RELAYER_WALLET_CLIENT,
} from './relayer.constants.js';
import {
  type DeleteRequest,
  type GrantRequest,
  type RegisterRequest,
  type RevokeRequest,
  type UpdateRequest,
} from './relayer.schemas.js';
import {
  type ConsentResult,
  type RegisterResult,
  type RelayerWalletClient,
  type RelayResult,
} from './relayer.types.js';
import { toHttpException } from './relayer.utils.js';

// Wraps signed EIP-712 messages in ...BySig transactions and pays their gas.
// The contracts verify the signatures, so the relayer can't forge or alter anything.
@Injectable()
export class RelayerService implements OnModuleInit {
  private readonly logger = new Logger(RelayerService.name);
  // Tail of the send queue. Each transaction is sent only after the previous one
  // has been sent, so two sends never race for the same account nonce.
  private sendQueue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly configService: ConfigService<ConsentLedgerConfig, true>,
    @Inject(NODE_CLIENT)
    private readonly publicClient: ConsentLedgerPublicClient,
    @Inject(RELAYER_WALLET_CLIENT)
    private readonly walletClient: RelayerWalletClient,
    @InjectQueryBuilder() private readonly queryBuilder: QueryBuilder,
  ) {}

  onModuleInit() {
    this.logger.log(
      `Relaying transactions from ${this.walletClient.account.address}`,
    );
  }

  async register(body: RegisterRequest): Promise<RegisterResult> {
    const { request } = await this.simulate(() =>
      this.publicClient.simulateContract({
        account: this.walletClient.account,
        address: this.datasetRegistryAddress(),
        abi: DatasetRegistryABI,
        functionName: 'registerDatasetBySig',
        args: [
          body.owner,
          body.cidDigest,
          body.category,
          body.deadline,
          body.signature,
        ],
      }),
    );
    const receipt = await this.sendAndWait(() =>
      this.walletClient.writeContract(request),
    );

    // The new id is assigned on-chain, so it's read from the emitted event.
    const [event] = parseEventLogs({
      abi: DatasetRegistryABI,
      eventName: 'DatasetRegistered',
      logs: receipt.logs,
    });
    if (!event) {
      throw new InternalServerErrorException({
        message: 'DatasetRegistered event not found in the receipt',
        txHash: receipt.transactionHash,
      });
    }

    return {
      ...this.toResult(receipt),
      datasetId: event.args.datasetId.toString(),
    };
  }

  async update(body: UpdateRequest): Promise<RelayResult> {
    const { request } = await this.simulate(() =>
      this.publicClient.simulateContract({
        account: this.walletClient.account,
        address: this.datasetRegistryAddress(),
        abi: DatasetRegistryABI,
        functionName: 'updateDatasetBySig',
        args: [body.datasetId, body.cidDigest, body.deadline, body.signature],
      }),
    );
    const receipt = await this.sendAndWait(() =>
      this.walletClient.writeContract(request),
    );

    return this.toResult(receipt);
  }

  async delete(body: DeleteRequest): Promise<RelayResult> {
    const { request } = await this.simulate(() =>
      this.publicClient.simulateContract({
        account: this.walletClient.account,
        address: this.datasetRegistryAddress(),
        abi: DatasetRegistryABI,
        functionName: 'deleteDatasetBySig',
        args: [body.datasetId, body.deadline, body.signature],
      }),
    );
    const receipt = await this.sendAndWait(() =>
      this.walletClient.writeContract(request),
    );

    return this.toResult(receipt);
  }

  async grant(body: GrantRequest): Promise<ConsentResult> {
    const { request } = await this.simulate(() =>
      this.publicClient.simulateContract({
        account: this.walletClient.account,
        address: this.consentManagerAddress(),
        abi: ConsentManagerABI,
        functionName: 'grantConsentBySig',
        args: [
          body.datasetId,
          body.grantee,
          body.purpose,
          body.expiresAt,
          body.deadline,
          body.signature,
        ],
      }),
    );

    // Saved before sending, so a database error doesn't cost gas. The text is only
    // the preimage of a public hash, so a row left by a failed transaction is harmless.
    await this.queryBuilder
      .insertInto('consent_purpose')
      .values({ purpose: body.purpose, text: body.purposeText })
      .onConflict((oc) => oc.column('purpose').doNothing())
      .execute();

    const receipt = await this.sendAndWait(() =>
      this.walletClient.writeContract(request),
    );

    return {
      ...this.toResult(receipt),
      consentId: getConsentId(body.datasetId, body.grantee, body.purpose),
    };
  }

  async revoke(body: RevokeRequest): Promise<ConsentResult> {
    const { request } = await this.simulate(() =>
      this.publicClient.simulateContract({
        account: this.walletClient.account,
        address: this.consentManagerAddress(),
        abi: ConsentManagerABI,
        functionName: 'revokeConsentBySig',
        args: [
          body.datasetId,
          body.grantee,
          body.purpose,
          body.deadline,
          body.signature,
        ],
      }),
    );
    const receipt = await this.sendAndWait(() =>
      this.walletClient.writeContract(request),
    );

    return {
      ...this.toResult(receipt),
      consentId: getConsentId(body.datasetId, body.grantee, body.purpose),
    };
  }

  // Runs the call against the current chain state without sending anything, so a bad
  // signature, a used nonce or an expired deadline fails here, for free.
  private async simulate<T>(simulation: () => Promise<T>): Promise<T> {
    try {
      return await simulation();
    } catch (error) {
      throw toHttpException(error, 'Simulation failed');
    }
  }

  private async sendAndWait(
    send: () => Promise<Hex>,
  ): Promise<TransactionReceipt> {
    let hash: Hex;
    try {
      hash = await this.enqueue(send);
    } catch (error) {
      // Gas estimation runs the call again, so a revert can still show up here
      // if the chain changed since the simulation.
      throw toHttpException(error, 'Failed to send the transaction');
    }
    this.logger.log(`Sent transaction ${hash}`);

    let receipt: TransactionReceipt;
    try {
      receipt = await this.publicClient.waitForTransactionReceipt({
        hash,
        timeout: RECEIPT_TIMEOUT_MS,
      });
    } catch (error) {
      // The transaction is already out; the client can follow it by its hash.
      if (error instanceof WaitForTransactionReceiptTimeoutError) {
        throw new GatewayTimeoutException({
          message: 'Transaction sent but not included in a block yet',
          txHash: hash,
        });
      }
      throw new BadGatewayException({
        message: 'Failed to fetch the transaction receipt',
        txHash: hash,
      });
    }

    // Passed the simulation but reverted in the block: another transaction
    // changed the state in between, e.g. used the same signature.
    if (receipt.status !== 'success') {
      throw new ConflictException({
        message: 'Transaction reverted on-chain',
        txHash: hash,
      });
    }

    return receipt;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.sendQueue.then(task);
    // The next task waits for this one whether it succeeded or failed.
    this.sendQueue = result.catch(() => undefined);
    return result;
  }

  private toResult(receipt: TransactionReceipt): RelayResult {
    return {
      txHash: receipt.transactionHash,
      blockNumber: receipt.blockNumber.toString(),
    };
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
}
