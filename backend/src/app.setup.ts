import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { Env, parseList } from './config/env.schema';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { MetricsService } from './modules/metrics/metrics.service';
import { httpMetricsMiddleware } from './modules/metrics/http-metrics.middleware';

export const API_PREFIX = 'api/v1';

/** Operational endpoints stay outside the versioned API prefix. */
export const UNPREFIXED_ROUTES = ['metrics', 'api/health/live', 'api/health/ready'];

/** Swagger is available outside production, or in production only when explicitly enabled. */
export function isSwaggerEnabled(env: Env): boolean {
  return env.APP_ENV !== 'production' || env.ENABLE_SWAGGER;
}

/**
 * Applies the global HTTP configuration. Used by the real server and by the e2e tests,
 * so both exercise exactly the same pipeline.
 */
export function configureApp(app: NestExpressApplication, env: Env): void {
  // Behind Nginx / a load balancer: read the real client IP and protocol from X-Forwarded-*.
  app.set('trust proxy', true);

  const swagger = isSwaggerEnabled(env);
  // The Swagger UI needs inline scripts, which a strict CSP would block. API responses are JSON,
  // so CSP only matters when Swagger is served.
  app.use(helmet({ contentSecurityPolicy: swagger ? false : undefined }));

  app.enableCors({
    origin: parseList(env.CORS_ORIGINS),
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
    exposedHeaders: ['X-Served-By', 'X-Request-ID'],
    credentials: false,
  });

  // Every response identifies the instance that served it (used by the demo to show load balancing).
  app.use(
    (_req: unknown, res: { setHeader(name: string, value: string): void }, next: () => void) => {
      res.setHeader('X-Served-By', env.INSTANCE_ID);
      next();
    },
  );
  app.use(httpMetricsMiddleware(app.get(MetricsService)));

  app.setGlobalPrefix(API_PREFIX, { exclude: UNPREFIXED_ROUTES });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  if (swagger) {
    setupSwagger(app, env);
  }
}

export function setupSwagger(app: INestApplication, env: Env): void {
  const config = new DocumentBuilder()
    .setTitle('HelpDesk Cloud API')
    .setDescription(
      'API de mesa de ayuda (tickets, comentarios, adjuntos, dashboard y administración)',
    )
    .setVersion(env.APP_VERSION)
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document, { jsonDocumentUrl: 'api/docs-json' });
}
