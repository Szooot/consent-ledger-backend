import {
  type Address,
  type Hex,
  isAddress,
  keccak256,
  maxUint256,
  maxUint64,
  stringToBytes,
} from 'viem';
import z from 'zod';
import { DATASET_CATEGORIES } from '../indexer/consent-ledger-indexer.constants.js';

// Unsigned integer from the contract (uint64, uint256). JSON numbers lose precision
// above 2^53, so large values come as decimal strings; small ones may be numbers.
function uint(max: bigint) {
  return z
    .union([z.string().regex(/^\d+$/, 'Expected a decimal string'), z.int()])
    .transform((value) => BigInt(value))
    .refine((value) => value >= 0n && value <= max, 'Out of range');
}

const uint256 = uint(maxUint256);
const uint64 = uint(maxUint64);

const address = z
  .string()
  .refine((value) => isAddress(value), 'Invalid EVM address')
  .transform((value) => value as Address);

// Lowercase, the same form viem returns and the indexer stores.
const bytes32 = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, 'Expected 32 bytes as 0x-prefixed hex')
  .transform((value) => value.toLowerCase() as Hex);

const signature = z
  .string()
  .regex(/^0x([0-9a-fA-F]{2})+$/, 'Expected 0x-prefixed hex')
  .transform((value) => value as Hex);

const category = z
  .int()
  .min(0)
  .max(DATASET_CATEGORIES.length - 1);

export const registerRequestSchema = z.object({
  owner: address,
  cidDigest: bytes32,
  category,
  deadline: uint256,
  signature,
});

export const updateRequestSchema = z.object({
  datasetId: uint256,
  cidDigest: bytes32,
  deadline: uint256,
  signature,
});

export const deleteRequestSchema = z.object({
  datasetId: uint256,
  deadline: uint256,
  signature,
});

export const grantRequestSchema = z
  .object({
    datasetId: uint256,
    grantee: address,
    purpose: bytes32,
    purposeText: z.string().min(1).max(1000),
    expiresAt: uint64,
    deadline: uint256,
    signature,
  })
  .refine(
    (body) => keccak256(stringToBytes(body.purposeText)) === body.purpose,
    {
      message: 'keccak256(purposeText) does not match purpose',
      path: ['purposeText'],
    },
  );

export const revokeRequestSchema = z.object({
  datasetId: uint256,
  grantee: address,
  purpose: bytes32,
  deadline: uint256,
  signature,
});

export type RegisterRequest = z.output<typeof registerRequestSchema>;
export type UpdateRequest = z.output<typeof updateRequestSchema>;
export type DeleteRequest = z.output<typeof deleteRequestSchema>;
export type GrantRequest = z.output<typeof grantRequestSchema>;
export type RevokeRequest = z.output<typeof revokeRequestSchema>;
