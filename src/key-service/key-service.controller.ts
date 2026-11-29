import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiGatewayTimeoutResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { type Address } from 'viem';
import { type AuthUser, CurrentAddress, JwtAuthGuard } from '../auth/index.js';
import { ApiZodBody } from '../utils/swagger.js';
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
@ApiTags('Key service')
@ApiBearerAuth()
@ApiBadRequestResponse({ description: 'Invalid body.' })
@ApiUnauthorizedResponse({ description: 'Missing, invalid or expired token.' })
@ApiBadGatewayResponse({ description: 'RPC request failed.' })
@ApiTooManyRequestsResponse({ description: 'Rate limit exceeded.' })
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
  @ApiOperation({
    summary: "Store a dataset's AES key",
    description:
      'Only the dataset owner, while the dataset is active. A new key replaces the old one.',
  })
  @ApiZodBody(storeKeyRequestSchema)
  @ApiCreatedResponse({ description: '`{ datasetId }`' })
  @ApiForbiddenResponse({
    description: 'The signed-in address does not own the dataset.',
  })
  @ApiNotFoundResponse({ description: 'Dataset not found.' })
  @ApiConflictResponse({ description: 'The dataset was deleted.' })
  storeKey(
    @CurrentAddress() owner: Address,
    @Body(new ZodValidationPipe(storeKeyRequestSchema)) body: StoreKeyRequest,
  ) {
    return this.keyService.storeKey(owner, body);
  }

  @Post('access')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Get a dataset's key under a valid consent",
    description:
      'Checks hasValidConsent on-chain, records the access with UsageLog.logUsage and only then returns the key.',
  })
  @ApiZodBody(accessRequestSchema)
  @ApiOkResponse({ description: '`{ requestId, evidenceHash, txHash, key }`' })
  @ApiForbiddenResponse({
    description: 'No valid consent for this dataset and purpose.',
  })
  @ApiNotFoundResponse({ description: 'No key stored for this dataset.' })
  @ApiConflictResponse({ description: 'logUsage reverted on-chain.' })
  @ApiGatewayTimeoutResponse({
    description:
      'Usage log sent but not confirmed in time; the key is not returned.',
  })
  requestAccess(
    @CurrentAddress() grantee: Address,
    @Body(new ZodValidationPipe(accessRequestSchema)) body: AccessRequest,
  ) {
    return this.keyService.requestAccess(grantee, body);
  }
}
