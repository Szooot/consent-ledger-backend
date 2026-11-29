import {
  type CustomTransport,
  type Hex,
  type PrivateKeyAccount,
  type WalletClient,
} from 'viem';
import z from 'zod';
import { type ConsentLedgerPublicClient } from '../indexer/index.js';
import { RELAYER_CONFIG_SCHEMA } from './relayer.constants.js';

export type RelayerConfig = z.infer<typeof RELAYER_CONFIG_SCHEMA>;

export type RelayerWalletClient = WalletClient<
  CustomTransport,
  ConsentLedgerPublicClient['chain'],
  PrivateKeyAccount
>;

export interface RelayResult {
  txHash: Hex;
  blockNumber: string;
}

export interface RegisterResult extends RelayResult {
  datasetId: string;
}

export interface ConsentResult extends RelayResult {
  consentId: Hex;
}
