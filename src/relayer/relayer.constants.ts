import { type Hex } from 'viem';
import z from 'zod';

export const RELAYER_CONFIG = 'CONSENT_LEDGER_RELAYER_CONFIG';
export const RELAYER_WALLET_CLIENT = 'CONSENT_LEDGER_RELAYER_WALLET_CLIENT';

export const RELAYER_CONFIG_SCHEMA = z.object({
  RELAYER_PRIVATE_KEY: z
    .string()
    .regex(/^0x[0-9a-fA-F]{64}$/, 'Expected a 0x-prefixed 32-byte hex key')
    .transform((value) => value as Hex),
});

export const RECEIPT_TIMEOUT_MS = 120_000;

export const RATE_LIMIT_TTL_MS = 60_000;
export const RATE_LIMIT_PER_IP = 20;
export const RATE_LIMIT_PER_SIGNER = 5;
