import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DbModule } from '../db/db.module.js';
import { ConsentLedgerIndexerModule } from '../indexer/index.js';
import { ConsentsController } from './consents.controller.js';
import { ConsentsService } from './consents.service.js';
import { DatasetsController } from './datasets.controller.js';
import { DatasetsService } from './datasets.service.js';
import { StatusController } from './status.controller.js';
import { StatusService } from './status.service.js';
import { UsagesController } from './usages.controller.js';
import { UsagesService } from './usages.service.js';

@Module({
  imports: [ConfigModule, ConsentLedgerIndexerModule, DbModule],
  controllers: [
    DatasetsController,
    ConsentsController,
    UsagesController,
    StatusController,
  ],
  providers: [DatasetsService, ConsentsService, UsagesService, StatusService],
})
export class ReadApiModule {}
