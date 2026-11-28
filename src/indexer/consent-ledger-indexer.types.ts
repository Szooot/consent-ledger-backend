import { type HttpTransport, type PublicClient } from 'viem';
import z from 'zod';
import {
  CONSENT_LEDGER_CONFIG_SCHEMA,
  CONSENT_LEDGER_SUPPORTED_CHAINS,
} from './consent-ledger-indexer.constants.js';

type SupportedChain = (typeof CONSENT_LEDGER_SUPPORTED_CHAINS)[number];

export type ConsentLedgerPublicClient = PublicClient<
  HttpTransport,
  SupportedChain
>;

export type ConsentLedgerConfig = z.infer<typeof CONSENT_LEDGER_CONFIG_SCHEMA>;
