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
import { DatasetsService } from './datasets.service.js';
import {
  datasetIdParamSchema,
  type ListDatasetsQuery,
  listDatasetsQuerySchema,
  type PaginationQuery,
  paginationQuerySchema,
} from './read-api.schemas.js';
import { UsagesService } from './usages.service.js';

@ApiTags('Datasets')
@ApiBadRequestResponse({ description: 'Invalid query or path parameter.' })
@Controller('datasets')
export class DatasetsController {
  constructor(
    private readonly datasetsService: DatasetsService,
    private readonly usagesService: UsagesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List indexed datasets',
    description:
      'Newest first. `hasKey` tells whether the key service holds the AES key.',
  })
  @ApiZodQuery(listDatasetsQuerySchema)
  @ApiOkResponse({ description: '`{ items, total, limit, offset }`' })
  list(
    @Query(new ZodValidationPipe(listDatasetsQuerySchema))
    query: ListDatasetsQuery,
  ) {
    return this.datasetsService.list(query);
  }

  @Get(':datasetId')
  @ApiOperation({
    summary: 'Dataset with its on-chain history',
    description:
      '`history` lists Registered, Updated and Deleted events in chain order.',
  })
  @ApiParam({ name: 'datasetId', description: 'Dataset id (decimal)' })
  @ApiOkResponse({ description: 'Dataset with `history`' })
  @ApiNotFoundResponse({ description: 'Dataset not indexed (yet).' })
  get(
    @Param('datasetId', new ZodValidationPipe(datasetIdParamSchema))
    datasetId: string,
  ) {
    return this.datasetsService.get(datasetId);
  }

  @Get(':datasetId/usages')
  @ApiOperation({ summary: 'Recorded uses of a dataset (UsageLog)' })
  @ApiParam({ name: 'datasetId', description: 'Dataset id (decimal)' })
  @ApiZodQuery(paginationQuerySchema)
  @ApiOkResponse({ description: '`{ items, total, limit, offset }`' })
  usages(
    @Param('datasetId', new ZodValidationPipe(datasetIdParamSchema))
    datasetId: string,
    @Query(new ZodValidationPipe(paginationQuerySchema))
    pagination: PaginationQuery,
  ) {
    return this.usagesService.list({ datasetId, ...pagination });
  }
}
