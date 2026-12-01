import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiZodQuery } from '../utils/swagger.js';
import { ZodValidationPipe } from '../utils/zod-validation.pipe.js';
import { ConsentsService } from './consents.service.js';
import {
  consentIdParamSchema,
  type ListConsentsQuery,
  listConsentsQuerySchema,
} from './read-api.schemas.js';

@ApiTags('Consents')
@ApiBadRequestResponse({ description: 'Invalid query or path parameter.' })
@Controller('consents')
export class ConsentsController {
  constructor(private readonly consentsService: ConsentsService) {}

  @Get()
  @ApiOperation({
    summary: 'List consents',
    description:
      'Filter by dataset, its owner, the grantee, the purpose or the status. Status is computed at read time: Valid, Expired, Revoked or DatasetDeleted. `expiresAt: null` means the consent never expires.',
  })
  @ApiZodQuery(listConsentsQuerySchema)
  @ApiOkResponse({ description: '`{ items, total, limit, offset }`' })
  list(
    @Query(new ZodValidationPipe(listConsentsQuerySchema))
    query: ListConsentsQuery,
  ) {
    return this.consentsService.list(query);
  }

  @Get(':consentId')
  @ApiOperation({
    summary: 'Consent with its grant and revoke history',
    description:
      'consentId = keccak256(abi.encode(datasetId, grantee, purpose)).',
  })
  @ApiParam({ name: 'consentId', description: '0x-prefixed 32-byte hex' })
  @ApiOkResponse({ description: 'Consent with `history` and `usagesCount`' })
  @ApiNotFoundResponse({ description: 'Consent not indexed (yet).' })
  get(
    @Param('consentId', new ZodValidationPipe(consentIdParamSchema))
    consentId: string,
  ) {
    return this.consentsService.get(consentId);
  }
}
