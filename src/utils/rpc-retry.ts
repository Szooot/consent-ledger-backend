import { Logger } from '@nestjs/common';
import {
  BaseError,
  ContractFunctionRevertedError,
  NonceTooLowError,
} from 'viem';

const RPC_RETRY_COUNT = 3;
const RPC_RETRY_DELAY_MS = 500;

const logger = new Logger('RpcRetry');

function findCause(
  error: unknown,
  type: abstract new (...args: never[]) => Error,
) {
  if (!(error instanceof BaseError)) return undefined;
  return error.walk((cause) => cause instanceof type) ?? undefined;
}

function isTransientReadError(error: unknown): boolean {
  return (
    error instanceof BaseError &&
    findCause(error, ContractFunctionRevertedError) === undefined
  );
}

function isStaleNonceError(error: unknown): boolean {
  return findCause(error, NonceTooLowError) !== undefined;
}

async function retry<T>(
  task: () => Promise<T>,
  shouldRetry: (error: unknown) => boolean,
  label: string,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      if (attempt > RPC_RETRY_COUNT || !shouldRetry(error)) throw error;

      const delayMs = RPC_RETRY_DELAY_MS * 2 ** (attempt - 1);
      logger.warn(
        `${label} failed (attempt ${attempt}), retrying in ${delayMs}ms: ${
          error instanceof BaseError ? error.shortMessage : String(error)
        }`,
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

export function retryRpcRead<T>(task: () => Promise<T>): Promise<T> {
  return retry(task, isTransientReadError, 'RPC read');
}

export function retryOnStaleNonce<T>(task: () => Promise<T>): Promise<T> {
  return retry(task, isStaleNonceError, 'Transaction send');
}
