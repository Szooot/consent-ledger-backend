# Consent Ledger: backend

Backend for a registry of consents to use data for training AI models. A data owner decides who may use their dataset, for what purpose and until when. Consents and uses are recorded on Ethereum chain, and files are stored encrypted on IPFS.

The contracts and their documentation live in a separate repository: [Szooot/consent-ledger](https://github.com/Szooot/consent-ledger). This repository holds the services that run alongside them: the relayer, the key service and the indexer.

One NestJS codebase runs as two processes: the API (`main.ts`: relayer, key service, read endpoints) and the indexer (`indexer.ts`). Restarting the API doesn't stop indexing, and the indexer never holds private keys.

## Relayer

The client never pays gas. They sign an EIP-712 message in their wallet, and the relayer wraps the signature in a `...BySig` transaction and pays for it from the `RELAYER_PRIVATE_KEY` wallet. The relayer has no permissions in the contracts: the contract verifies the signature itself, so the relayer can't forge or alter anything.

| Endpoint | Request body | Contract function |
|---|---|---|
| `POST /relay/register` | `owner, cidDigest, category, deadline, signature` | `DatasetRegistry.registerDatasetBySig` |
| `POST /relay/update` | `datasetId, cidDigest, deadline, signature` | `DatasetRegistry.updateDatasetBySig` |
| `POST /relay/delete` | `datasetId, deadline, signature` | `DatasetRegistry.deleteDatasetBySig` |
| `POST /relay/grant` | `datasetId, grantee, purpose, purposeText, expiresAt, deadline, signature` | `ConsentManager.grantConsentBySig` |
| `POST /relay/revoke` | `datasetId, grantee, purpose, deadline, signature` | `ConsentManager.revokeConsentBySig` |

Each request goes through the same steps:

1. **Validation** of the request body.
2. **`simulateContract`**, so a bad signature, a stale nonce or an expired `deadline` fails without paying gas. Contract errors are returned as readable responses.
3. **Sending the transaction** through a queue, one at a time per wallet, so the account nonce is never duplicated.
4. **Waiting for the receipt** and checking that it succeeded.
5. **Response** with `txHash` and the result: `datasetId` from the `DatasetRegistered` event, or `consentId` computed from `datasetId`, `grantee` and `purpose`.

On `/relay/grant` the backend also stores the readable purpose text, after checking that `keccak256(purposeText) == purpose`.

Since the relayer pays for every valid signature, requests are rate limited per address and per IP.

## Key service

Files on IPFS are encrypted with AES keys, and this service is the only place a key can be obtained: only with a valid consent and always with an entry in `UsageLog`. Keys are stored encrypted with `MASTER_KEY`. Clients and companies sign in with their wallet (a SIWE-style signed message exchanged for a JWT), so the service knows who is asking.

**Storing a key: `POST /keys { datasetId, key }`.** After registering a dataset, the client sends its AES key. The backend checks on-chain that the signed-in address owns the dataset and that the dataset is active, then stores the key encrypted. After a file update, a new key replaces the old one.

**Company access: `POST /access { datasetId, purpose }`.**

1. Check `hasValidConsent(datasetId, company, purpose)` on-chain. If `false`, deny. The decision is always based on the contract, never on the indexer's tables.
2. Check that a key for the dataset exists.
3. Save the request with a UUID and compute `evidenceHash = keccak256(UUID)`.
4. Call `UsageLog.logUsage(...)` from the `LOGGER_PRIVATE_KEY` wallet (which holds `LOGGER_ROLE`) and wait for the receipt. The contract checks the consent again, so a consent revoked in the meantime blocks the release.
5. Only then return the key. The company fetches the file from IPFS and decrypts it locally.

A key is never released without an on-chain trace.

**Deleting a dataset.** When the indexer sees `DatasetDeleted`, it deletes the stored key (crypto-shredding), which makes the file on IPFS unreadable for anyone who doesn't have the key yet. Revoking a single consent doesn't delete the key, because other companies may still hold valid consents for the same dataset; it only stops releases to that company.

## Indexer

Contracts keep state in mappings, which can't be searched. The indexer reads events from the three contracts and builds queryable tables in Postgres. They're a read copy for the frontend; the chain stays the source of truth.

Every `INDEXER_INTERVAL_MS` (12 s by default), the indexer:

1. Takes the current block minus `INDEXER_CONFIRMATIONS` as the safe head, so it never has to handle reorgs.
2. Starts from the last checkpoint + 1, or from `START_BLOCK` (the deployment block) on the first run.
3. Fetches logs in batches of `INDEXER_BATCH_SIZE` blocks, shrinking the batch on RPC errors.
4. Decodes the events and applies them together with the new checkpoint in one database transaction, so a crash never loses or duplicates data. A unique `(tx_hash, log_index)` key makes reprocessing harmless.

| Event | State change |
|---|---|
| `DatasetRegistered` | insert into `datasets` |
| `DatasetUpdated` | update `cid_digest` |
| `DatasetDeleted` | `active = false`, delete the stored key |
| `ConsentGranted` | upsert into `consents`, clearing `revoked_at` |
| `ConsentRevoked` | set `revoked_at` |
| `DataUsed` | insert into `usages` |

Every event is also kept raw in `events` for audits. Expiry emits no event, so a consent's status (valid, expired, revoked, dataset deleted) is computed at read time.

The tables are served by read endpoints: `GET /datasets`, `GET /datasets/:id`, `GET /consents`, `GET /datasets/:id/usages` and `GET /usages`.
