-- CreateTable
CREATE TABLE "consent_purpose" (
    "purpose" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consent_purpose_pkey" PRIMARY KEY ("purpose")
);
