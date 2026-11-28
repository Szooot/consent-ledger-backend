-- CreateEnum
CREATE TYPE "consent_ledger_dataset_category" AS ENUM ('Other', 'Medical', 'Genetic', 'Biometric', 'Financial', 'Location', 'Behavioral', 'Communication', 'Demographic', 'Employment', 'Education');

-- CreateEnum
CREATE TYPE "consent_ledger_dataset_event_type" AS ENUM ('Registered', 'Updated', 'Deleted');

-- CreateEnum
CREATE TYPE "consent_ledger_consent_event_type" AS ENUM ('Granted', 'Revoked');

-- CreateTable
CREATE TABLE "consent_ledger_indexer_run" (
    "date" TIMESTAMP(3) NOT NULL,
    "chainId" BIGINT NOT NULL,
    "runner" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "blockStart" BIGINT NOT NULL,
    "blockEnd" BIGINT NOT NULL,
    "eventsCount" INTEGER NOT NULL,

    CONSTRAINT "consent_ledger_indexer_run_pkey" PRIMARY KEY ("date","chainId","runner","version")
);

-- CreateTable
CREATE TABLE "consent_ledger_dataset" (
    "datasetId" BIGINT NOT NULL,
    "owner" TEXT NOT NULL,
    "category" "consent_ledger_dataset_category" NOT NULL,
    "cidDigest" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAtBlock" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAtBlock" BIGINT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAtBlock" BIGINT,
    "deletedAt" TIMESTAMP(3),
    "createdTransaction" TEXT NOT NULL,

    CONSTRAINT "consent_ledger_dataset_pkey" PRIMARY KEY ("datasetId")
);

-- CreateTable
CREATE TABLE "consent_ledger_dataset_event" (
    "blockNumber" BIGINT NOT NULL,
    "logIndex" INTEGER NOT NULL,
    "transactionHash" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "type" "consent_ledger_dataset_event_type" NOT NULL,
    "datasetId" BIGINT NOT NULL,
    "owner" TEXT,
    "category" "consent_ledger_dataset_category",
    "cidDigest" TEXT,

    CONSTRAINT "consent_ledger_dataset_event_pkey" PRIMARY KEY ("blockNumber","logIndex")
);

-- CreateTable
CREATE TABLE "consent_ledger_consent" (
    "consentId" TEXT NOT NULL,
    "datasetId" BIGINT NOT NULL,
    "grantee" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "grantedAtBlock" BIGINT NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL,
    "revokedAtBlock" BIGINT,
    "revokedAt" TIMESTAMP(3),
    "grantsCount" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "consent_ledger_consent_pkey" PRIMARY KEY ("consentId")
);

-- CreateTable
CREATE TABLE "consent_ledger_consent_event" (
    "blockNumber" BIGINT NOT NULL,
    "logIndex" INTEGER NOT NULL,
    "transactionHash" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "type" "consent_ledger_consent_event_type" NOT NULL,
    "consentId" TEXT NOT NULL,
    "datasetId" BIGINT NOT NULL,
    "grantee" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),

    CONSTRAINT "consent_ledger_consent_event_pkey" PRIMARY KEY ("blockNumber","logIndex")
);

-- CreateTable
CREATE TABLE "consent_ledger_usage" (
    "blockNumber" BIGINT NOT NULL,
    "logIndex" INTEGER NOT NULL,
    "transactionHash" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "consentId" TEXT NOT NULL,
    "datasetId" BIGINT NOT NULL,
    "grantee" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "evidenceHash" TEXT NOT NULL,

    CONSTRAINT "consent_ledger_usage_pkey" PRIMARY KEY ("blockNumber","logIndex")
);

-- CreateIndex
CREATE INDEX "consent_ledger_dataset_owner_idx" ON "consent_ledger_dataset"("owner");

-- CreateIndex
CREATE INDEX "consent_ledger_dataset_event_datasetId_idx" ON "consent_ledger_dataset_event"("datasetId");

-- CreateIndex
CREATE INDEX "consent_ledger_consent_datasetId_idx" ON "consent_ledger_consent"("datasetId");

-- CreateIndex
CREATE INDEX "consent_ledger_consent_grantee_idx" ON "consent_ledger_consent"("grantee");

-- CreateIndex
CREATE INDEX "consent_ledger_consent_event_consentId_idx" ON "consent_ledger_consent_event"("consentId");

-- CreateIndex
CREATE UNIQUE INDEX "consent_ledger_usage_evidenceHash_key" ON "consent_ledger_usage"("evidenceHash");

-- CreateIndex
CREATE INDEX "consent_ledger_usage_consentId_idx" ON "consent_ledger_usage"("consentId");

-- CreateIndex
CREATE INDEX "consent_ledger_usage_datasetId_idx" ON "consent_ledger_usage"("datasetId");

-- CreateIndex
CREATE INDEX "consent_ledger_usage_grantee_idx" ON "consent_ledger_usage"("grantee");
