import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { env } from './config/env.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // Admite únicamente los orígenes configurados para Vite y Nginx.
  app.enableCors({
    origin: env.corsOrigins,
    exposedHeaders: ['Content-Disposition'],
  });
  // Valida los DTOs y descarta campos que no estén declarados.
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.enableShutdownHooks();
  await app.listen(env.port);
}
await bootstrap();
