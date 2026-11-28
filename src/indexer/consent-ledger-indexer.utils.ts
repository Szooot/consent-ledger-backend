import {
  type Address,
  createPublicClient,
  encodeAbiParameters,
  extractChain,
  type Hex,
  http,
  keccak256,
} from 'viem';
import z from 'zod';
import { type dbEnums } from '../db/index.js';
import {
  CONSENT_LEDGER_CONFIG_SCHEMA,
  CONSENT_LEDGER_SUPPORTED_CHAINS,
  DATASET_CATEGORIES,
} from './consent-ledger-indexer.constants.js';
import { UnknownDatasetCategoryError } from './consent-ledger-indexer.errors.js';
import {
  type ConsentLedgerConfig,
  type ConsentLedgerPublicClient,
} from './consent-ledger-indexer.types.js';

type SupportedChainId = (typeof CONSENT_LEDGER_SUPPORTED_CHAINS)[number]['id'];

const MAX_DATE_MS = 8_640_000_000_000_000n;

export interface GetClientForChainOptions {
  chainId: number;
  rpcUrl?: string | null;
  authToken?: string | null;
}

function assertIsSupportedChainId(
  chainId: number,
): asserts chainId is SupportedChainId {
  const isSupported = CONSENT_LEDGER_SUPPORTED_CHAINS.map(
    (chain) => chain.id as number,
  ).includes(chainId);

  if (!isSupported) {
    throw new TypeError(`Unsupported Consent Ledger chain id: "${chainId}"`);
  }
}

export function createClientForChainOrThrow({
  chainId,
  rpcUrl,
  authToken,
}: GetClientForChainOptions): ConsentLedgerPublicClient {
  assertIsSupportedChainId(chainId);

  const chain = extractChain({
    chains: CONSENT_LEDGER_SUPPORTED_CHAINS,
    id: chainId,
  });
  const transport = http(rpcUrl ?? undefined, {
    fetchOptions:
      typeof authToken === 'string' && authToken !== ''
        ? {
            headers: {
              Authorization: `Bearer ${authToken}`,
            },
          }
        : undefined,
    timeout: 60_000,
  });

  return createPublicClient({
    chain: chain,
    transport,
  }) as ConsentLedgerPublicClient;
}

export function validateConsentLedgerConfig(
  config: Record<string, unknown>,
): ConsentLedgerConfig {
  const result = CONSENT_LEDGER_CONFIG_SCHEMA.safeParse(config);

  if (!result.success) {
    throw new TypeError(
      `Invalid Consent Ledger config provided:\n\n${z.prettifyError(result.error)}`,
    );
  }

  return result.data;
}

export function getConsentId(
  datasetId: bigint,
  grantee: Address,
  purpose: Hex,
): Hex {
  return keccak256(
    encodeAbiParameters(
      [{ type: 'uint256' }, { type: 'address' }, { type: 'bytes32' }],
      [datasetId, grantee, purpose],
    ),
  );
}

export function categoryFromContractValue(
  value: number,
): dbEnums.consent_ledger_dataset_category {
  const category = DATASET_CATEGORIES[value];

  if (category === undefined) {
    throw new UnknownDatasetCategoryError(value);
  }

  return category;
}

export function unixSecondsToTimestamp(seconds: bigint): Date | 'infinity' {
  const milliseconds = seconds * 1000n;

  if (milliseconds > MAX_DATE_MS) {
    return 'infinity';
  }

  return new Date(Number(milliseconds));
}
