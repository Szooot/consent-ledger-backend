import { type Address, type Chain, isAddress } from 'viem';
import { foundry, mainnet, sepolia } from 'viem/chains';
import z from 'zod';

const evmAddress = z.custom<Address>((value) => {
  return typeof value === 'string' && isAddress(value);
}, 'Invalid EVM address');

function optional<T extends z.ZodType>(schema: T) {
  return z.preprocess(
    (value) => (value === '' ? undefined : value),
    schema.optional(),
  );
}

export const NODE_CLIENT = 'CONSENT_LEDGER_NODE_CLIENT';

export const CONSENT_LEDGER_SUPPORTED_CHAINS = [
  sepolia,
  mainnet,
  foundry,
] as const satisfies Chain[];

export const DEFAULT_BATCH_BLOCK_SIZE = 1000n;

export const CONSENT_LEDGER_CONFIG_SCHEMA = z.object({
  CONSENT_LEDGER_CHAIN_ID: z.coerce.number(),
  CONSENT_LEDGER_RPC_URL: optional(z.url()),
  CONSENT_LEDGER_RPC_AUTH_TOKEN: optional(z.string()),
  DATASET_REGISTRY_CONTRACT_ADDRESS: evmAddress,
  CONSENT_MANAGER_CONTRACT_ADDRESS: evmAddress,
  USAGE_LOG_CONTRACT_ADDRESS: evmAddress,
  CONSENT_LEDGER_ORIGIN_BLOCK: z.coerce.bigint().min(0n),
  CONSENT_LEDGER_BATCH_BLOCK_SIZE: optional(
    z.coerce.bigint().min(1n),
  ).transform((value) => value ?? DEFAULT_BATCH_BLOCK_SIZE),
  FINALIZED_HEIGHT_MAX_DIFFERENCE: optional(
    z.coerce.bigint().min(0n).max(128n),
  ),
});

export const DATASET_CATEGORIES = [
  'Other',
  'Medical',
  'Genetic',
  'Biometric',
  'Financial',
  'Location',
  'Behavioral',
  'Communication',
  'Demographic',
  'Employment',
  'Education',
] as const;
