import { type dbEnums } from '../db/index.js';
import { CONSENT_STATUSES } from './read-api.constants.js';

export type ConsentStatus = (typeof CONSENT_STATUSES)[number];

export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface CompanySummary {
  name: string;
  verified: boolean;
}

export interface DatasetResponse {
  datasetId: string;
  owner: string;
  category: dbEnums.consent_ledger_dataset_category;
  cidDigest: string;
  active: boolean;
  hasKey: boolean;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  createdTransaction: string;
}

export interface DatasetEventResponse {
  type: dbEnums.consent_ledger_dataset_event_type;
  blockNumber: string;
  transactionHash: string;
  timestamp: Date;
  cidDigest: string | null;
}

export interface DatasetDetailsResponse extends DatasetResponse {
  history: DatasetEventResponse[];
}

export interface ConsentResponse {
  consentId: string;
  datasetId: string;
  owner: string | null;
  grantee: string;
  company: CompanySummary | null;
  purpose: string;
  purposeText: string | null;
  expiresAt: Date | null;
  status: ConsentStatus;
  grantedAt: Date;
  revokedAt: Date | null;
  grantsCount: number;
}

export interface ConsentEventResponse {
  type: dbEnums.consent_ledger_consent_event_type;
  blockNumber: string;
  transactionHash: string;
  timestamp: Date;
  expiresAt: Date | null;
}

export interface ConsentDetailsResponse extends ConsentResponse {
  usagesCount: number;
  history: ConsentEventResponse[];
}

export interface UsageResponse {
  evidenceHash: string;
  consentId: string;
  datasetId: string;
  grantee: string;
  company: CompanySummary | null;
  purpose: string;
  purposeText: string | null;
  blockNumber: string;
  transactionHash: string;
  timestamp: Date;
}

export interface RunnerStatusResponse {
  runner: string;
  version: number;
  lastIndexedBlock: string;
  lastRunAt: Date;
  blocksBehind: string | null;
  secondsBehind: number | null;
}

export interface ChainHeadResponse {
  latestBlock: string;
  latestBlockAt: Date;
  finalizedBlock: string;
  finalizedBlockAt: Date;
}

export interface IndexerStatusResponse {
  chainId: number;
  chain: ChainHeadResponse | null;
  runners: RunnerStatusResponse[];
}
