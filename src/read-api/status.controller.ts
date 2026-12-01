import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { StatusService } from './status.service.js';

@ApiTags('Status')
@Controller('status')
export class StatusController {
  constructor(private readonly statusService: StatusService) {}

  @Get('indexer')
  @ApiOperation({
    summary: 'Last indexed block of each indexer runner',
    description:
      'The read endpoints lag behind the chain by the time to finality (about 13 minutes on Ethereum).',
  })
  @ApiOkResponse({
    description:
      '`{ chainId, runners: [{ runner, version, lastIndexedBlock, lastRunAt }] }`',
  })
  indexer() {
    return this.statusService.indexer();
  }
}
