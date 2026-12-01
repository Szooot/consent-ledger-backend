import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from './auth/index.js';
import { CompaniesModule } from './companies/index.js';
import { ConsentLedgerIndexerModule } from './indexer/index.js';
import { DbModule } from './db/db.module.js';
import { KeyServiceModule } from './key-service/index.js';
import { ReadApiModule } from './read-api/index.js';
import { RelayerModule } from './relayer/index.js';

@Module({
  imports: [
    ConfigModule.forRoot(),
    ScheduleModule.forRoot(),
    DbModule,
    ConsentLedgerIndexerModule,
    RelayerModule,
    AuthModule,
    KeyServiceModule,
    CompaniesModule,
    ReadApiModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
