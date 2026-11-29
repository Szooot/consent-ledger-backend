-- CreateEnum
CREATE TYPE "company_verification_method" AS ENUM ('Dns', 'Admin');

-- CreateTable
CREATE TABLE "company" (
    "address" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "domain" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "verificationMethod" "company_verification_method",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "company_pkey" PRIMARY KEY ("address")
);

-- CreateIndex
CREATE INDEX "company_domain_idx" ON "company"("domain");
