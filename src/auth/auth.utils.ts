import z from 'zod';
import { AUTH_CONFIG_SCHEMA } from './auth.constants.js';
import { type AuthConfig } from './auth.types.js';

export function validateAuthConfig(
  config: Record<string, unknown>,
): AuthConfig {
  const result = AUTH_CONFIG_SCHEMA.safeParse(config);

  if (!result.success) {
    throw new TypeError(
      `Invalid auth config provided:\n\n${z.prettifyError(result.error)}`,
    );
  }

  return result.data;
}
