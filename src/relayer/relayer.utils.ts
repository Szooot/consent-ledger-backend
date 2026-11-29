import {
  BadGatewayException,
  BadRequestException,
  type HttpException,
} from '@nestjs/common';
import {
  BaseError,
  ContractFunctionRevertedError,
  createWalletClient,
  custom,
  type Hex,
  nonceManager,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import z from 'zod';
import { type ConsentLedgerPublicClient } from '../indexer/index.js';
import { RELAYER_CONFIG_SCHEMA } from './relayer.constants.js';
import {
  type RelayerConfig,
  type RelayerWalletClient,
} from './relayer.types.js';

export function validateRelayerConfig(
  config: Record<string, unknown>,
): RelayerConfig {
  const result = RELAYER_CONFIG_SCHEMA.safeParse(config);

  if (!result.success) {
    throw new TypeError(
      `Invalid relayer config provided:\n\n${z.prettifyError(result.error)}`,
    );
  }

  return result.data;
}

export function createRelayerWalletClient(
  privateKey: Hex,
  publicClient: ConsentLedgerPublicClient,
): RelayerWalletClient {
  return createWalletClient({
    account: privateKeyToAccount(privateKey, { nonceManager }),
    chain: publicClient.chain,
    transport: custom(publicClient),
  });
}

export function toHttpException(
  error: unknown,
  message: string,
): HttpException {
  if (error instanceof BaseError) {
    const revert = error.walk(
      (cause) => cause instanceof ContractFunctionRevertedError,
    );

    if (revert instanceof ContractFunctionRevertedError) {
      return new BadRequestException({
        message: 'Transaction would revert',
        error: revert.data?.errorName ?? revert.reason ?? 'unknown',
        args: revert.data?.args,
      });
    }

    return new BadGatewayException({ message, details: error.shortMessage });
  }

  return new BadGatewayException({ message });
}
