import { type Selectable } from 'kysely';
import { type Address } from 'viem';
import z from 'zod';
import { type DB } from '../db/index.js';
import { COMPANIES_CONFIG_SCHEMA } from './companies.constants.js';

export type CompaniesConfig = z.infer<typeof COMPANIES_CONFIG_SCHEMA>;

export type CompanyRow = Selectable<DB['company']>;

export interface CompanyResponse {
  address: Address;
  name: string;
  description: string | null;
  domain: string | null;
  verified: boolean;
  verifiedAt: Date | null;
  verificationMethod: CompanyRow['verificationMethod'];
}

export interface DnsRecord {
  name: string;
  type: 'TXT';
  value: string;
}

export interface OwnCompanyResponse extends CompanyResponse {
  dnsRecord: DnsRecord | null;
}
