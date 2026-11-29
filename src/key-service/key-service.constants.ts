import { type Hex } from 'viem';
import z from 'zod';

export const KEY_SERVICE_CONFIG = 'CONSENT_LEDGER_KEY_SERVICE_CONFIG';
export const LOGGER_WALLET_CLIENT = 'CONSENT_LEDGER_LOGGER_WALLET_CLIENT';

const hex32 = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, 'Expected a 0x-prefixed 32-byte hex value')
  .transform((value) => value as Hex);

export const KEY_SERVICE_CONFIG_SCHEMA = z.object({
  // Encrypts the stored dataset keys (AES-256-GCM). In production it belongs in
  // a KMS, not in an env variable.
  MASTER_KEY: hex32,
  // Wallet holding LOGGER_ROLE in UsageLog; it calls logUsage and pays its gas.
  LOGGER_PRIVATE_KEY: hex32,
});

// How long to wait for logUsage to be included in a block.
export const RECEIPT_TIMEOUT_MS = 120_000;

// Every key release costs the logger wallet gas, so it's limited per signed-in
// address, on top of the per-IP limit.
export const RATE_LIMIT_PER_ADDRESS = 10;
