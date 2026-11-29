import { type Address } from 'viem';
import z from 'zod';
import { AUTH_CONFIG_SCHEMA } from './auth.constants.js';

export type AuthConfig = z.infer<typeof AUTH_CONFIG_SCHEMA>;

// Contents of an access token. `sub` is the signed-in wallet address.
export interface AccessTokenPayload {
  sub: Address;
}

// What the guard puts on the request after checking the token.
export interface AuthUser {
  address: Address;
}

export interface LoginResult {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  address: Address;
}
