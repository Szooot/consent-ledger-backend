import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ConsentLedgerIndexerModule } from './indexer/index.js';
import { DbModule } from './db/db.module.js';

@Module({
  imports: [
    ConfigModule.forRoot(),
    ScheduleModule.forRoot(),
    DbModule,
    ConsentLedgerIndexerModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
