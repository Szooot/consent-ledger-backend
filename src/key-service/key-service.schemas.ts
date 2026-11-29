import { type Hex, maxUint256 } from 'viem';
import z from 'zod';

const uint256 = z
  .union([z.string().regex(/^\d+$/, 'Expected a decimal string'), z.int()])
  .transform((value) => BigInt(value))
  .refine((value) => value >= 0n && value <= maxUint256, 'Out of range');

// Lowercase, the same form viem returns and the indexer stores.
const bytes32 = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, 'Expected 32 bytes as 0x-prefixed hex')
  .transform((value) => value.toLowerCase() as Hex);

export const storeKeyRequestSchema = z.object({
  datasetId: uint256,
  // Raw AES-256 key of the dataset file: 32 bytes.
  key: bytes32,
});

export const accessRequestSchema = z.object({
  datasetId: uint256,
  purpose: bytes32,
});

export type StoreKeyRequest = z.output<typeof storeKeyRequestSchema>;
export type AccessRequest = z.output<typeof accessRequestSchema>;
