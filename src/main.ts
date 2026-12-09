import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';

(BigInt.prototype as any).toJSON = function () {
  return this.toString();
};

const logger = new ConsoleLogger({
  json: process.env.NODE_ENV === 'production',
});

function exitOnFatalError(reason: string) {
  return (err: unknown) => {
    logger.error(
      `${reason}: ${err instanceof Error ? err.message : String(err)}`,
      err instanceof Error ? err.stack : undefined,
      'Process',
    );
    process.exit(1);
  };
}

process.on('uncaughtException', exitOnFatalError('Uncaught exception'));
process.on('unhandledRejection', exitOnFatalError('Unhandled rejection'));

function corsOrigins(): string[] | true {
  const origins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter((origin) => origin !== '');

  return origins.length > 0 ? origins : true;
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: logger });
  app.enableShutdownHooks();
  app.enableCors({ origin: corsOrigins() });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Consent Ledger API')
    .setDescription(
      'Relayer, wallet sign-in and consent-gated key service for Consent Ledger.',
    )
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup(
    'docs',
    app,
    SwaggerModule.createDocument(app, swaggerConfig),
  );

  await app.listen(process.env.PORT ?? 3000);
}

await bootstrap().catch(exitOnFatalError('Failed to start the app'));
