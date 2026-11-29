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

// How long to wait for a sent transaction to be included in a block. On Sepolia a
// block comes every 12 s, so this leaves room for a congested network.
export const RECEIPT_TIMEOUT_MS = 120_000;

// The relayer pays gas for every valid signature, so requests are rate limited.
// Both limits apply at once, per minute.
export const RATE_LIMIT_TTL_MS = 60_000;
// Per client IP.
export const RATE_LIMIT_PER_IP = 20;
// Per signer: the owner address on /relay/register, the dataset id elsewhere,
// since only the dataset owner can sign for a dataset.
export const RATE_LIMIT_PER_SIGNER = 5;
