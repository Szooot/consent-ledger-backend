import z from 'zod';

export const AUTH_CONFIG = 'CONSENT_LEDGER_AUTH_CONFIG';

export const AUTH_CONFIG_SCHEMA = z.object({
  // HMAC secret for access tokens (HS256).
  JWT_SECRET: z.string().min(32, 'Use at least 32 characters'),
  // Host of the frontend, e.g. "localhost:5173". It's part of the signed message,
  // and wallets warn when it doesn't match the page asking for the signature.
  AUTH_DOMAIN: z.string().min(1),
});

// How long a sign-in nonce stays valid.
export const NONCE_TTL_MS = 5 * 60_000;

// How long an access token stays valid, in seconds.
export const ACCESS_TOKEN_TTL_S = 60 * 60;
