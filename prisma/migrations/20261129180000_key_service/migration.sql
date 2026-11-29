-- CreateEnum
CREATE TYPE "access_request_status" AS ENUM ('Pending', 'Released', 'Failed');

-- CreateTable
CREATE TABLE "auth_nonce" (
    "nonce" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "auth_nonce_pkey" PRIMARY KEY ("nonce")
);

-- CreateTable
CREATE TABLE "dataset_key" (
    "datasetId" BIGINT NOT NULL,
    "ciphertext" BYTEA NOT NULL,
    "iv" BYTEA NOT NULL,
    "authTag" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dataset_key_pkey" PRIMARY KEY ("datasetId")
);

-- CreateTable
CREATE TABLE "access_request" (
    "id" TEXT NOT NULL,
    "datasetId" BIGINT NOT NULL,
    "grantee" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "evidenceHash" TEXT NOT NULL,
    "status" "access_request_status" NOT NULL DEFAULT 'Pending',
    "txHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "access_request_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "access_request_evidenceHash_key" ON "access_request"("evidenceHash");

-- CreateIndex
CREATE INDEX "access_request_datasetId_idx" ON "access_request"("datasetId");

-- CreateIndex
CREATE INDEX "access_request_grantee_idx" ON "access_request"("grantee");
