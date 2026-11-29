import { resolveTxt } from 'node:dns/promises';
import { type Address, getAddress } from 'viem';
import z from 'zod';
import {
  COMPANIES_CONFIG_SCHEMA,
  DNS_RECORD_KEY,
  DNS_RECORD_PREFIX,
} from './companies.constants.js';
import {
  type CompaniesConfig,
  type CompanyResponse,
  type CompanyRow,
  type DnsRecord,
} from './companies.types.js';

const MISSING_RECORD_CODES = new Set(['ENOTFOUND', 'ENODATA']);

export function validateCompaniesConfig(
  config: Record<string, unknown>,
): CompaniesConfig {
  const result = COMPANIES_CONFIG_SCHEMA.safeParse(config);

  if (!result.success) {
    throw new TypeError(
      `Invalid companies config provided:\n\n${z.prettifyError(result.error)}`,
    );
  }

  return result.data;
}

export function dnsRecordFor(domain: string, address: Address): DnsRecord {
  return {
    name: `${DNS_RECORD_PREFIX}${domain}`,
    type: 'TXT',
    value: `${DNS_RECORD_KEY}=${address}`,
  };
}

export async function findDnsAddresses(domain: string): Promise<string[]> {
  let records: string[][];
  try {
    records = await resolveTxt(`${DNS_RECORD_PREFIX}${domain}`);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== undefined && MISSING_RECORD_CODES.has(code)) {
      return [];
    }
    throw error;
  }

  const prefix = `${DNS_RECORD_KEY}=`;
  return records
    .map((chunks) => chunks.join('').trim())
    .filter((record) => record.startsWith(prefix))
    .map((record) => record.slice(prefix.length).trim());
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export function toCompanyResponse(row: CompanyRow): CompanyResponse {
  return {
    address: getAddress(row.address),
    name: row.name,
    description: row.description,
    domain: row.domain,
    verified: row.verifiedAt !== null,
    verifiedAt: row.verifiedAt,
    verificationMethod: row.verificationMethod,
  };
}
