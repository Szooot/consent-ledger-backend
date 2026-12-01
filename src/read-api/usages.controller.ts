import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiZodQuery } from '../utils/swagger.js';
import { ZodValidationPipe } from '../utils/zod-validation.pipe.js';
import {
  type ListUsagesQuery,
  listUsagesQuerySchema,
} from './read-api.schemas.js';
import { UsagesService } from './usages.service.js';

@ApiTags('Usages')
@Controller('usages')
export class UsagesController {
  constructor(private readonly usagesService: UsagesService) {}

  @Get()
  @ApiOperation({
    summary: 'List recorded uses (UsageLog.DataUsed)',
    description:
      'Newest first. Filter by dataset, its owner, the grantee or the consent.',
  })
  @ApiZodQuery(listUsagesQuerySchema)
  @ApiOkResponse({ description: '`{ items, total, limit, offset }`' })
  @ApiBadRequestResponse({ description: 'Invalid query parameter.' })
  list(
    @Query(new ZodValidationPipe(listUsagesQuerySchema))
    query: ListUsagesQuery,
  ) {
    return this.usagesService.list(query);
  }
}
