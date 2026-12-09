# Consent Ledger: backend

Backend for a registry of consents to use data for training AI models. A data owner decides who may use their dataset, for what purpose and until when. Consents and uses are recorded on Ethereum chain, and files are stored encrypted on IPFS.

The contracts and their documentation live in a separate repository: [Szooot/consent-ledger](https://github.com/Szooot/consent-ledger). This repository holds the services that run alongside them: the relayer, the key service and the indexer.

Everything runs in one NestJS application (`main.ts`). The indexer runs inside it on a schedule (`@nestjs/schedule`) and holds no private keys.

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

On `/relay/grant` the backend also stores the readable purpose text in `consent_purpose`, after checking that `keccak256(purposeText) == purpose`.

Since the relayer pays for every valid signature, requests are rate limited per IP and per signer: the `owner` on `/relay/register`, the `datasetId` on the other endpoints, since only the dataset owner can sign for it.

## Key service

Files on IPFS are encrypted with AES keys, and this service is the only place a key can be obtained: only with a valid consent and always with an entry in `UsageLog`. Keys are stored encrypted with `MASTER_KEY` (AES-256-GCM, with the dataset id bound to each ciphertext).

**Signing in.** Clients and companies sign in with their wallet using Sign-In with Ethereum (EIP-4361), so the service knows who is asking. `GET /auth/nonce` returns a one-time nonce; the wallet signs a SIWE message containing it, and `POST /auth/login { message, signature }` checks the signature, the domain (`AUTH_DOMAIN`) and the chain, uses up the nonce and returns a JWT valid for one hour. `POST /keys` and `POST /access` require it as `Authorization: Bearer <token>`.

`AUTH_DOMAIN` must equal the host the frontend runs on, port included, because the wallet puts `window.location.host` into the SIWE message: `localhost:3001` locally, and the frontend's own domain (e.g. `consent-ledger.vercel.app`) in production. With any other value every login fails, and with it `/keys`, `/access` and `/companies/me`. Set `CORS_ORIGINS` to the frontend's origin (e.g. `https://consent-ledger.vercel.app`, comma-separated for several); without it, every origin is allowed, which is fine only locally.

**Storing a key: `POST /keys { datasetId, key }`.** After registering a dataset, the client sends its AES key. The backend checks on-chain that the signed-in address owns the dataset and that the dataset is active, then stores the key encrypted. After a file update, a new key replaces the old one.

**Company access: `POST /access { datasetId, purpose }`.**

1. Check `hasValidConsent(datasetId, company, purpose)` on-chain. If `false`, deny. The decision is always based on the contract, never on the indexer's tables.
2. Check that a key for the dataset exists and decrypts, so a usage is never logged for a key that can't be released.
3. Save the request in `access_request` with a UUID and compute `evidenceHash = keccak256(UUID)`.
4. Call `UsageLog.logUsage(...)` from the `LOGGER_PRIVATE_KEY` wallet (which holds `LOGGER_ROLE`) and wait for the receipt. The contract checks the consent again, so a consent revoked in the meantime blocks the release.
5. Only then return the key, with `requestId`, `evidenceHash` and `txHash`. The company fetches the file from IPFS and decrypts it locally.

A key is never released without an on-chain trace. Each request ends as `Released` or `Failed`; if the receipt doesn't arrive in time, it stays `Pending` with its `txHash` and no key is returned. Releases are rate limited per signed-in address, because each one costs the logger wallet gas.

**Deleting a dataset.** When the indexer sees `DatasetDeleted`, it deletes the stored key in the same transaction (crypto-shredding), which makes the file on IPFS unreadable for anyone who doesn't have the key yet. Revoking a single consent doesn't delete the key, because other companies may still hold valid consents for the same dataset; it only stops releases to that company.

## Companies

Data owners stay pseudonymous: they are only a wallet address, with no profile, name or email. Companies are the opposite, because an owner has to know who they grant consent to. A company signs in with its wallet and creates a public profile (`PUT /companies/me { name, description, domain }`). Owners pick a company from `GET /companies`, and the frontend puts its address as `grantee` in the signed consent. The contracts don't know about roles: an address is a company because it has a profile. Key release still depends only on `hasValidConsent`.

A profile is listed only once verified, in one of two ways:

- **DNS.** The company adds a TXT record to its domain, and `POST /companies/me/verify` checks it. Only whoever controls the domain can link it to a wallet:

  | Name | Type | Value |
  |---|---|---|
  | `_consent-ledger.example.com` | `TXT` | `consent-ledger-address=0x...` |

- **Admin.** An address listed in `ADMIN_ADDRESSES` verifies the company manually (`POST /companies/:address/verification`), e.g. after checking it outside the app.

Changing the name or the domain resets verification, so a verified company can't later pose as another one.

## Indexer

Contracts keep state in mappings, which can't be searched or listed. The indexer reads events from the three contracts and builds queryable tables in Postgres. They're a read copy for the frontend; the chain stays the source of truth.

Each contract has its own runner: `DatasetRegistryIndexerRunner`, `ConsentManagerIndexerRunner` and `UsageLogIndexerRunner`. They share the logic of `AbstractConsentLedgerIndexerRunner` and track their progress separately. Once at startup and then every minute, each runner:

1. **Finds where to continue.** The last row in `consent_ledger_indexer_run` for its name, version and chain id gives `blockEnd + 1`. Without such a row it starts from `CONSENT_LEDGER_ORIGIN_BLOCK`.
2. **Stops at the `finalized` block**, which a reorg can't remove, so reorgs never have to be handled. `FINALIZED_HEIGHT_MAX_DIFFERENCE` lets it get closer to the chain head, at the risk of indexing blocks that a reorg later drops.
3. **Fetches logs** of its events in ranges of `CONSENT_LEDGER_BATCH_BLOCK_SIZE` blocks, sorts them by block, transaction and log index, and adds block timestamps. If the RPC request times out, it retries the same range with half the size.
4. **Saves the range in one database transaction**: the changes and a new `consent_ledger_indexer_run` row. Either the whole range is saved and the progress moves, or nothing is saved. It then continues with the next range until it reaches the finalized block.

A failed run is retried after 60 seconds, and a run never starts while the previous one is still going. Bumping a runner's version (`getVersion`) makes it find no matching run, so it wipes its tables and indexes everything again from the origin block.

| Event | State change |
|---|---|
| `DatasetRegistered` | insert into `consent_ledger_dataset` |
| `DatasetUpdated` | update `cidDigest` |
| `DatasetDeleted` | `active = false`, set `deletedAt`, delete the key from `dataset_key` |
| `ConsentGranted` | upsert into `consent_ledger_consent`: new expiry, revocation cleared, `grantsCount + 1` |
| `ConsentRevoked` | set `revokedAt` |
| `DataUsed` | insert into `consent_ledger_usage` |

Dataset and consent events are also kept one by one in `consent_ledger_dataset_event` and `consent_ledger_consent_event`, so the full history is available for audits. Consents and usages carry `consentId = keccak256(abi.encode(datasetId, grantee, purpose))`, the same id the contract computes. An expiry beyond the range of a JavaScript date (e.g. `type(uint64).max` for "never") is stored as `infinity`. Expiry emits no event, so a consent's status (valid, expired, revoked, dataset deleted) is computed at read time.

Since the runners are independent, their tables can be a few blocks apart for a moment: a consent may show up before the dataset it refers to.

## Read API

Public `GET` endpoints serve the indexer's tables to the frontend. They need no sign-in, since the same data is public on-chain. Lists take `limit` (up to 100) and `offset` and return `{ items, total, limit, offset }`.

| Endpoint | Filters | Returns |
|---|---|---|
| `GET /datasets` | `owner`, `category`, `active` | datasets, newest first, with `hasKey` (whether the key service holds the key) |
| `GET /datasets/:id` | | the dataset with its `history` of on-chain events |
| `GET /datasets/:id/usages` | | recorded uses of the dataset |
| `GET /consents` | `datasetId`, `owner`, `grantee`, `purpose`, `status` | consents with the readable `purposeText` and the grantee's `company` |
| `GET /consents/:consentId` | | the consent with its grant/revoke `history` and `usagesCount` |
| `GET /usages` | `datasetId`, `owner`, `grantee`, `consentId` | recorded uses, newest first |
| `GET /status/indexer` | | the latest and finalized blocks, and the last indexed block and lag of each runner |

A consent's `status` (`Valid`, `Expired`, `Revoked`, `DatasetDeleted`) is computed at read time, and `expiresAt: null` means it never expires. The tables follow the chain only up to the finalized block, so a fresh transaction shows up in the read API about 15 minutes later (two epochs to finality, plus up to a minute until the next indexer run). The relayer response already carries the `txHash`, so the frontend can show the transaction as pending until then. `GET /status/indexer` shows the lag: the latest and finalized blocks, and for each runner its last indexed block with `blocksBehind` and `secondsBehind` relative to the latest block.

## Running locally

```bash
cp .env.example .env
docker compose up -d          # Postgres on localhost:8099
npm install
npm run migration:deploy      # creates the tables
npm run migration:generate    # generates Kysely types into src/db/auto-generated
npm run start:dev
```

API docs (Swagger UI) are served at `http://localhost:3000/docs`, and the OpenAPI document at `/docs-json`.

`CONSENT_LEDGER_RPC_URL` must be a dedicated endpoint (Alchemy, Infura or similar). Public load-balanced endpoints such as publicnode route consecutive calls to different nodes, which return inconsistent state: a stale `pending` nonce, or an "unknown block" error for a block another node just returned. The backend absorbs short glitches: viem retries HTTP 429/5xx and rate limit errors, contract reads and simulations are retried up to 3 times unless the contract reverted, a send rejected with "nonce too low" is retried with a fresh nonce, and the indexer reruns a failed range after 60 seconds without losing progress. None of this makes an inconsistent endpoint reliable.

Every variable is described in `.env.example`. The Sepolia contract addresses and the deployment block come from [`deployments/sepolia/addresses.json`](https://github.com/Szooot/consent-ledger/blob/main/deployments/sepolia/addresses.json) in the contracts repository.

## Deploying to a VM

The production setup is one Linux VM running `docker-compose.prod.yml`. The frontend is hosted separately on Vercel. The compose file runs four services:

| Service | Role |
|---|---|
| `database` | Postgres 18 with data in the `postgres_data` volume, reachable only inside the compose network |
| `migrate` | Runs `prisma migrate deploy` once and exits; the backend starts only after it succeeds |
| `backend` | The app from the `Dockerfile`, as the unprivileged `node` user, reachable only through Caddy |
| `caddy` | Reverse proxy on ports 80 and 443 that gets and renews a Let's Encrypt certificate for `API_DOMAIN` |

The `Dockerfile` has three stages: `build` installs all dependencies, generates the Kysely types and compiles; `prod-deps` installs production dependencies only; `runtime` copies `dist` and those dependencies and runs `node dist/main.js` (what `npm run start:prod` runs, without npm in between, so the app receives `SIGTERM` directly and shuts down cleanly). `migrate` reuses the `build` stage, since the Prisma CLI is a dev dependency.

**1. Create the VM.** On Azure for Students, create an Ubuntu 24.04 LTS VM. B2s (4 GB RAM) is recommended; B1s (1 GB) runs the app but can run out of memory while building the image, so add swap first (`sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile`). In the network security group, allow inbound 80 and 443 from anywhere and 22 only from your IP; never open 3000 or 5432. Under the public IP's configuration, set a DNS name label: the VM gets `<label>.<region>.cloudapp.azure.com`, which is the `API_DOMAIN`.

**2. Install Docker.**

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER   # log out and back in
```

**3. Configure.**

```bash
git clone https://github.com/Szooot/consent-ledger-backend.git
cd consent-ledger-backend
cp .env.production.example .env.production
chmod 600 .env.production
```

Fill in `.env.production`. The values that differ from local development:

- `API_DOMAIN`: the VM's DNS name.
- `AUTH_DOMAIN`: the Vercel host without scheme, e.g. `consent-ledger.vercel.app`. It must match the host the frontend runs on, or every SIWE login fails. Vercel preview deployments have their own hosts, so sign-in works only on the production domain.
- `CORS_ORIGINS`: the Vercel origin with scheme, e.g. `https://consent-ledger.vercel.app`.
- `POSTGRES_PASSWORD`: a random hex string (`openssl rand -hex 24`). `DATABASE_URL` is built from it in the compose file.
- `CONSENT_LEDGER_RPC_URL`: a dedicated endpoint, see above.
- `JWT_SECRET`, `MASTER_KEY`, `RELAYER_PRIVATE_KEY`, `LOGGER_PRIVATE_KEY`: new secrets for production. Keep a copy of `MASTER_KEY` outside the VM: without it no stored dataset key can be decrypted.

**4. Start.**

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
docker compose --env-file .env.production -f docker-compose.prod.yml logs -f backend
```

The API is then served at `https://<API_DOMAIN>`, with Swagger UI at `/docs`. On first start the indexer reads all events from `CONSENT_LEDGER_ORIGIN_BLOCK`, and `GET /status/indexer` shows its progress. In the Vercel project, point the frontend's API URL at `https://<API_DOMAIN>`.

**Updating.** `git pull`, then run the same `up -d --build` command: it rebuilds the image, applies new migrations and restarts the backend.

**Backups.** The database is a read copy of the chain except for `dataset_key`, `access_request`, `consent_purpose`, `company` and `auth_nonce`, which exist only here. Back them up with:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T database pg_dump -U postgres postgres | gzip > backup-$(date +%F).sql.gz
```
