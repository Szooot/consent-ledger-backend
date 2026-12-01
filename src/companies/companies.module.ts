import { type FactoryProvider, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthModule } from '../auth/index.js';
import { DbModule } from '../db/db.module.js';
import {
  COMPANIES_CONFIG,
  COMPANIES_CONFIG_SCHEMA,
} from './companies.constants.js';
import { CompaniesController } from './companies.controller.js';
import { CompaniesService } from './companies.service.js';
import { type CompaniesConfig } from './companies.types.js';
import { validateCompaniesConfig } from './companies.utils.js';

const companiesConfig: FactoryProvider<CompaniesConfig> = {
  provide: COMPANIES_CONFIG,
  useFactory: (configService: ConfigService) => {
    const keys = Object.keys(COMPANIES_CONFIG_SCHEMA.shape);
    return validateCompaniesConfig(
      Object.fromEntries(keys.map((key) => [key, configService.get(key)])),
    );
  },
  inject: [ConfigService],
};

@Module({
  imports: [ConfigModule, DbModule, AuthModule],
  controllers: [CompaniesController],
  providers: [companiesConfig, CompaniesService],
})
export class CompaniesModule {}
