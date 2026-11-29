import { getAddress, isAddress } from 'viem';
import z from 'zod';

export const COMPANIES_CONFIG = 'CONSENT_LEDGER_COMPANIES_CONFIG';

export const COMPANIES_CONFIG_SCHEMA = z.object({
  ADMIN_ADDRESSES: z
    .string()
    .optional()
    .transform((value) =>
      (value ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item !== ''),
    )
    .refine(
      (items) => items.every((item) => isAddress(item)),
      'Expected comma-separated EVM addresses',
    )
    .transform((items) => items.map((item) => getAddress(item))),
});

export const DNS_RECORD_PREFIX = '_consent-ledger.';
export const DNS_RECORD_KEY = 'consent-ledger-address';

export const RATE_LIMIT_PER_ADDRESS = 10;
