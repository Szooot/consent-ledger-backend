import z from 'zod';

export const AUTH_CONFIG = 'CONSENT_LEDGER_AUTH_CONFIG';

export const AUTH_CONFIG_SCHEMA = z.object({
  JWT_SECRET: z.string().min(32, 'Use at least 32 characters'),
  AUTH_DOMAIN: z.string().min(1),
});

export const NONCE_TTL_MS = 5 * 60_000;

export const ACCESS_TOKEN_TTL_S = 60 * 60;
