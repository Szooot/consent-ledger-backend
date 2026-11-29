import { type Address } from 'viem';
import z from 'zod';
import { AUTH_CONFIG_SCHEMA } from './auth.constants.js';

export type AuthConfig = z.infer<typeof AUTH_CONFIG_SCHEMA>;

export interface AccessTokenPayload {
  sub: Address;
}

export interface AuthUser {
  address: Address;
}

export interface LoginResult {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  address: Address;
}
