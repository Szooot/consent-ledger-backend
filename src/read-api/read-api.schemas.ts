import { type Address, getAddress, type Hex, isAddress } from 'viem';
import z from 'zod';
import { DATASET_CATEGORIES } from '../indexer/consent-ledger-indexer.constants.js';
import {
  CONSENT_STATUSES,
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
} from './read-api.constants.js';

const address = z
  .string()
  .refine((value) => isAddress(value), 'Invalid EVM address')
  .transform((value) => getAddress(value) as Address);

const uint = z
  .string()
  .regex(/^\d{1,78}$/, 'Expected a decimal number')
  .transform((value) => BigInt(value).toString());

const bytes32 = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, 'Expected 32 bytes as 0x-prefixed hex')
  .transform((value) => value.toLowerCase() as Hex);

const boolean = z
  .enum(['true', 'false'])
  .optional()
  .transform((value) => (value === undefined ? undefined : value === 'true'));

const pagination = {
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE_LIMIT)
    .default(DEFAULT_PAGE_LIMIT),
  offset: z.coerce.number().int().min(0).default(0),
};

export const datasetIdParamSchema = uint;
export const consentIdParamSchema = bytes32;

export const listDatasetsQuerySchema = z.object({
  owner: address.optional(),
  category: z.enum(DATASET_CATEGORIES).optional(),
  active: boolean,
  ...pagination,
});

export const listConsentsQuerySchema = z.object({
  datasetId: uint.optional(),
  owner: address.optional(),
  grantee: address.optional(),
  purpose: bytes32.optional(),
  status: z.enum(CONSENT_STATUSES).optional(),
  ...pagination,
});

export const listUsagesQuerySchema = z.object({
  datasetId: uint.optional(),
  owner: address.optional(),
  grantee: address.optional(),
  consentId: bytes32.optional(),
  ...pagination,
});

export const paginationQuerySchema = z.object(pagination);

export type ListDatasetsQuery = z.output<typeof listDatasetsQuerySchema>;
export type ListConsentsQuery = z.output<typeof listConsentsQuerySchema>;
export type ListUsagesQuery = z.output<typeof listUsagesQuerySchema>;
export type PaginationQuery = z.output<typeof paginationQuerySchema>;
