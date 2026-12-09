import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { StatusService } from './status.service.js';

@ApiTags('Status')
@Controller('status')
export class StatusController {
  constructor(private readonly statusService: StatusService) {}

  @Get('indexer')
  @ApiOperation({
    summary: 'Indexing progress and lag behind the chain head',
    description:
      'The indexer reads only finalized blocks, so the read endpoints lag behind the chain by the time to finality (about 15 minutes on Ethereum). `blocksBehind` and `secondsBehind` compare the last indexed block of each runner with the latest block. `chain` is null when the RPC endpoint cannot be reached.',
  })
  @ApiOkResponse({
    description:
      '`{ chainId, chain: { latestBlock, latestBlockAt, finalizedBlock, finalizedBlockAt }, runners: [{ runner, version, lastIndexedBlock, lastRunAt, blocksBehind, secondsBehind }] }`',
  })
  indexer() {
    return this.statusService.indexer();
  }
}
