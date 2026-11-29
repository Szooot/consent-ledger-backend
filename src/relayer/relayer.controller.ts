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
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiGatewayTimeoutResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ApiZodBody } from '../utils/swagger.js';
import { ZodValidationPipe } from '../utils/zod-validation.pipe.js';
import {
  type DeleteRequest,
  deleteRequestSchema,
  type GrantRequest,
  grantRequestSchema,
  type RegisterRequest,
  registerRequestSchema,
  type RevokeRequest,
  revokeRequestSchema,
  type UpdateRequest,
  updateRequestSchema,
} from './relayer.schemas.js';
import { RelayerService } from './relayer.service.js';

@ApiTags('Relayer')
@ApiBadRequestResponse({
  description:
    'Invalid body, or the transaction would revert (`error` holds the contract error name, e.g. SignatureExpired).',
})
@ApiConflictResponse({
  description: 'Passed the simulation but reverted on-chain.',
})
@ApiBadGatewayResponse({ description: 'RPC request failed.' })
@ApiGatewayTimeoutResponse({
  description:
    'Transaction sent but not included in a block in time; follow it by `txHash`.',
})
@ApiTooManyRequestsResponse({ description: 'Rate limit exceeded.' })
@Controller('relay')
@UseGuards(ThrottlerGuard)
export class RelayerController {
  constructor(private readonly relayerService: RelayerService) {}

  @Post('register')
  @ApiOperation({
    summary: 'Register a dataset (DatasetRegistry.registerDatasetBySig)',
  })
  @ApiZodBody(registerRequestSchema, 'Signed RegisterDataset message')
  @ApiCreatedResponse({ description: '`{ txHash, blockNumber, datasetId }`' })
  register(
    @Body(new ZodValidationPipe(registerRequestSchema)) body: RegisterRequest,
  ) {
    return this.relayerService.register(body);
  }

  @Post('update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Update a dataset's file (DatasetRegistry.updateDatasetBySig)",
  })
  @ApiZodBody(updateRequestSchema, 'Signed UpdateDataset message')
  @ApiOkResponse({ description: '`{ txHash, blockNumber }`' })
  update(
    @Body(new ZodValidationPipe(updateRequestSchema)) body: UpdateRequest,
  ) {
    return this.relayerService.update(body);
  }

  @Post('delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete a dataset (DatasetRegistry.deleteDatasetBySig)',
  })
  @ApiZodBody(deleteRequestSchema, 'Signed DeleteDataset message')
  @ApiOkResponse({ description: '`{ txHash, blockNumber }`' })
  delete(
    @Body(new ZodValidationPipe(deleteRequestSchema)) body: DeleteRequest,
  ) {
    return this.relayerService.delete(body);
  }

  @Post('grant')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Grant a consent (ConsentManager.grantConsentBySig)',
    description:
      'Also stores `purposeText`, which must satisfy keccak256(purposeText) == purpose.',
  })
  @ApiZodBody(grantRequestSchema, 'Signed GrantConsent message')
  @ApiOkResponse({ description: '`{ txHash, blockNumber, consentId }`' })
  grant(@Body(new ZodValidationPipe(grantRequestSchema)) body: GrantRequest) {
    return this.relayerService.grant(body);
  }

  @Post('revoke')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Revoke a consent (ConsentManager.revokeConsentBySig)',
  })
  @ApiZodBody(revokeRequestSchema, 'Signed RevokeConsent message')
  @ApiOkResponse({ description: '`{ txHash, blockNumber, consentId }`' })
  revoke(
    @Body(new ZodValidationPipe(revokeRequestSchema)) body: RevokeRequest,
  ) {
    return this.relayerService.revoke(body);
  }
}
