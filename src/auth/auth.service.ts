import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { generateSiweNonce, parseSiweMessage } from 'viem/siwe';
import { InjectQueryBuilder, type QueryBuilder } from '../db/index.js';
import {
  type ConsentLedgerConfig,
  type ConsentLedgerPublicClient,
  NODE_CLIENT,
} from '../indexer/index.js';
import {
  ACCESS_TOKEN_TTL_S,
  AUTH_CONFIG,
  NONCE_TTL_MS,
} from './auth.constants.js';
import { type LoginRequest } from './auth.schemas.js';
import {
  type AccessTokenPayload,
  type AuthConfig,
  type LoginResult,
} from './auth.types.js';

@Injectable()
export class AuthService {
  constructor(
    @Inject(AUTH_CONFIG) private readonly authConfig: AuthConfig,
    private readonly configService: ConfigService<ConsentLedgerConfig, true>,
    @Inject(NODE_CLIENT)
    private readonly publicClient: ConsentLedgerPublicClient,
    private readonly jwtService: JwtService,
    @InjectQueryBuilder() private readonly queryBuilder: QueryBuilder,
  ) {}

  async createNonce(): Promise<{ nonce: string }> {
    const nonce = generateSiweNonce();

    await this.queryBuilder
      .deleteFrom('auth_nonce')
      .where('expiresAt', '<', new Date())
      .execute();
    await this.queryBuilder
      .insertInto('auth_nonce')
      .values({ nonce, expiresAt: new Date(Date.now() + NONCE_TTL_MS) })
      .execute();

    return { nonce };
  }

  async login({ message, signature }: LoginRequest): Promise<LoginResult> {
    const fields = this.parseMessage(message);

    const usedNonce = await this.queryBuilder
      .deleteFrom('auth_nonce')
      .where('nonce', '=', fields.nonce)
      .where('expiresAt', '>', new Date())
      .returning('nonce')
      .executeTakeFirst();
    if (!usedNonce) {
      throw new UnauthorizedException('Unknown or expired nonce');
    }

    const chainId = this.configService.get('CONSENT_LEDGER_CHAIN_ID', {
      infer: true,
    });
    if (fields.chainId !== chainId) {
      throw new UnauthorizedException(`Message must be for chain ${chainId}`);
    }

    const valid = await this.publicClient.verifySiweMessage({
      message,
      signature,
      domain: this.authConfig.AUTH_DOMAIN,
      nonce: fields.nonce,
    });
    if (!valid) {
      throw new UnauthorizedException('Invalid signature or message');
    }

    const payload: AccessTokenPayload = { sub: fields.address };
    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.authConfig.JWT_SECRET,
      expiresIn: ACCESS_TOKEN_TTL_S,
    });

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: ACCESS_TOKEN_TTL_S,
      address: fields.address,
    };
  }

  private parseMessage(message: string) {
    const { address, nonce, chainId } = parseSiweMessage(message);

    if (!address || !nonce || chainId === undefined) {
      throw new UnauthorizedException('Malformed SIWE message');
    }

    return { address, nonce, chainId };
  }
}
