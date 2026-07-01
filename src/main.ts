import { NestFactory } from '@nestjs/core';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import * as compression from 'compression';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { WinstonLogger } from './common/utils/logger';

async function bootstrap() {
  const logger = WinstonLogger.getInstance();

  const app = await NestFactory.create(AppModule, {
    logger: logger,
  });

  const configService = app.get(ConfigService);
  const port = configService.get<number>('PORT', 3000);
  const nodeEnv = configService.get<string>('NODE_ENV', 'development');

  // ── Security Middleware
  app.use(helmet());
  app.use(compression());

  // ── CORS
  app.enableCors({
    origin: configService.get<string>('FRONTEND_URL', 'http://localhost:4000'),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
  });

  // ── API Versioning
  app.enableVersioning({ type: VersioningType.URI });
  app.setGlobalPrefix('api');

  // ── Global Pipes
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // ── Global Filters & Interceptors
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(
    new LoggingInterceptor(),
    new TransformInterceptor(),
  );

  // ── Swagger Documentation
  if (nodeEnv !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('Government Grants Monitoring System')
      .setDescription(
        'Production-ready API for Government Grants Monitoring, Transparency & Community Development',
      )
      .setVersion('1.0')
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        'JWT-auth',
      )
      .addTag('Auth', 'Authentication & Authorization')
      .addTag('Users', 'User Management')
      .addTag('Categories', 'Dynamic Category Management')
      .addTag('Groups', 'Community Group Management')
      .addTag('Grants', 'Grant Programs Management')
      .addTag('Applications', 'Grant Applications')
      .addTag('Projects', 'Project Monitoring')
      .addTag('Withdrawals', 'Secure Withdrawal System')
      .addTag('Finance', 'Financial Ledger & Wallets')
      .addTag('Notifications', 'Notification Center')
      .addTag('Analytics', 'Reports & Dashboards')
      .addTag('Audit', 'Audit Trail')
      .addTag('Health', 'System Health')
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  await app.listen(port);
  logger.log(`🚀 Application running on: http://localhost:${port}/api`, 'Bootstrap');
  logger.log(`📚 Swagger docs: http://localhost:${port}/api/docs`, 'Bootstrap');
  logger.log(`🌍 Environment: ${nodeEnv}`, 'Bootstrap');
}

bootstrap();
