import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { type Address } from 'viem';
import { type AuthUser, CurrentAddress, JwtAuthGuard } from '../auth/index.js';
import { ZodValidationPipe } from '../utils/zod-validation.pipe.js';
import { RATE_LIMIT_PER_ADDRESS } from './key-service.constants.js';
import {
  type AccessRequest,
  accessRequestSchema,
  type StoreKeyRequest,
  storeKeyRequestSchema,
} from './key-service.schemas.js';
import { KeyService } from './key-service.service.js';

// JwtAuthGuard runs first and sets `user`, so the "signer" limit can count requests
// per signed-in address. The "ip" limit keeps its default.
@Controller()
@UseGuards(JwtAuthGuard, ThrottlerGuard)
@Throttle({
  signer: {
    limit: RATE_LIMIT_PER_ADDRESS,
    getTracker: (req) => `address:${(req.user as AuthUser).address}`,
  },
})
export class KeyServiceController {
  constructor(private readonly keyService: KeyService) {}

  @Post('keys')
  storeKey(
    @CurrentAddress() owner: Address,
    @Body(new ZodValidationPipe(storeKeyRequestSchema)) body: StoreKeyRequest,
  ) {
    return this.keyService.storeKey(owner, body);
  }

  @Post('access')
  @HttpCode(HttpStatus.OK)
  requestAccess(
    @CurrentAddress() grantee: Address,
    @Body(new ZodValidationPipe(accessRequestSchema)) body: AccessRequest,
  ) {
    return this.keyService.requestAccess(grantee, body);
  }
}
