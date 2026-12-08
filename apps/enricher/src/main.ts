import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module.js';

// No HTTP nor gRPC server: events in, jobs and gRPC calls out
async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  app.enableShutdownHooks();
}
await bootstrap();
