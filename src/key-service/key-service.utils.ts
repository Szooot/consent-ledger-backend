import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import {
  createWalletClient,
  custom,
  type Hex,
  hexToBytes,
  nonceManager,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import z from 'zod';
import { type ConsentLedgerPublicClient } from '../indexer/index.js';
import { KEY_SERVICE_CONFIG_SCHEMA } from './key-service.constants.js';
import {
  type EncryptedKey,
  type KeyServiceConfig,
  type LoggerWalletClient,
} from './key-service.types.js';

const ALGORITHM = 'aes-256-gcm';
// 96-bit IV, the size GCM is designed for. A fresh random one for every encryption.
const IV_LENGTH = 12;

export function validateKeyServiceConfig(
  config: Record<string, unknown>,
): KeyServiceConfig {
  const result = KEY_SERVICE_CONFIG_SCHEMA.safeParse(config);

  if (!result.success) {
    throw new TypeError(
      `Invalid key service config provided:\n\n${z.prettifyError(result.error)}`,
    );
  }

  return result.data;
}

export function createLoggerWalletClient(
  privateKey: Hex,
  publicClient: ConsentLedgerPublicClient,
): LoggerWalletClient {
  return createWalletClient({
    account: privateKeyToAccount(privateKey, { nonceManager }),
    chain: publicClient.chain,
    transport: custom(publicClient),
  });
}

// The dataset id is bound to the ciphertext as additional authenticated data, so
// a ciphertext copied to another dataset's row fails to decrypt.
function datasetAad(datasetId: bigint): Buffer {
  return Buffer.from(`dataset:${datasetId}`);
}

export function encryptDatasetKey(
  masterKey: Hex,
  datasetId: bigint,
  key: Hex,
): EncryptedKey {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, hexToBytes(masterKey), iv);
  cipher.setAAD(datasetAad(datasetId));

  const ciphertext = Buffer.concat([
    cipher.update(hexToBytes(key)),
    cipher.final(),
  ]);

  return { ciphertext, iv, authTag: cipher.getAuthTag() };
}

// Throws if the master key is wrong or the stored data was changed.
export function decryptDatasetKey(
  masterKey: Hex,
  datasetId: bigint,
  { ciphertext, iv, authTag }: EncryptedKey,
): Hex {
  const decipher = createDecipheriv(ALGORITHM, hexToBytes(masterKey), iv);
  decipher.setAAD(datasetAad(datasetId));
  decipher.setAuthTag(authTag);

  const key = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

  return `0x${key.toString('hex')}`;
}
