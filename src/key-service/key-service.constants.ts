import { type Hex } from 'viem';
import z from 'zod';

export const KEY_SERVICE_CONFIG = 'CONSENT_LEDGER_KEY_SERVICE_CONFIG';
export const LOGGER_WALLET_CLIENT = 'CONSENT_LEDGER_LOGGER_WALLET_CLIENT';

const hex32 = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, 'Expected a 0x-prefixed 32-byte hex value')
  .transform((value) => value as Hex);

export const KEY_SERVICE_CONFIG_SCHEMA = z.object({
  MASTER_KEY: hex32,
  LOGGER_PRIVATE_KEY: hex32,
});

export const RECEIPT_TIMEOUT_MS = 120_000;

export const RATE_LIMIT_PER_ADDRESS = 10;
