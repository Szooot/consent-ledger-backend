import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import pg from 'pg';

@Injectable()
export class PostgresService {
  private readonly logger = new Logger(PostgresService.name);
  public pool: pg.Pool;

  constructor(configService: ConfigService) {
    this.pool = new pg.Pool({
      connectionString: configService.get<string>('DATABASE_URL'),
    });

    this.pool.on('error', (err) => {
      this.logger.error(
        `Idle database connection failed: ${err.message}`,
        err.stack,
      );
    });
  }
}
