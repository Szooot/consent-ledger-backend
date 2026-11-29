import {
  type CustomTransport,
  type Hex,
  type PrivateKeyAccount,
  type WalletClient,
} from 'viem';
import z from 'zod';
import { type ConsentLedgerPublicClient } from '../indexer/index.js';
import { KEY_SERVICE_CONFIG_SCHEMA } from './key-service.constants.js';

export type KeyServiceConfig = z.infer<typeof KEY_SERVICE_CONFIG_SCHEMA>;

export type LoggerWalletClient = WalletClient<
  CustomTransport,
  ConsentLedgerPublicClient['chain'],
  PrivateKeyAccount
>;

// A dataset key encrypted with the master key, as stored in `dataset_key`.
export interface EncryptedKey {
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
}

export interface StoreKeyResult {
  datasetId: string;
}

export interface AccessResult {
  requestId: string;
  evidenceHash: Hex;
  txHash: Hex;
  key: Hex;
}
