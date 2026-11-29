import { type Address, getAddress, isAddress } from 'viem';
import z from 'zod';

const domain = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
    'Expected a domain name like example.com, without scheme or path',
  );

export const upsertCompanyRequestSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(1000).optional(),
  domain: domain.optional(),
});

export const listCompaniesQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  includeUnverified: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

export const addressParamSchema = z
  .string()
  .refine((value) => isAddress(value), 'Invalid EVM address')
  .transform((value) => getAddress(value) as Address);

export type UpsertCompanyRequest = z.output<typeof upsertCompanyRequestSchema>;
export type ListCompaniesQuery = z.output<typeof listCompaniesQuerySchema>;
