import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PostgresService } from './postgres.service.js';
import { queryBuilderProviders } from './query-builder.js';

@Module({
  imports: [ConfigModule],
  providers: [PostgresService, ...queryBuilderProviders],
  exports: [PostgresService, ...queryBuilderProviders],
})
export class DbModule {}
