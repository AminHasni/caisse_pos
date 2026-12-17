import cors from 'cors';
import express, { type ErrorRequestHandler, type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import type { Pool } from 'mysql2/promise';
import { createAuthRouter, createBootstrapRouter } from './auth/routes';
import { createMysqlAuthRepository } from './auth/mysqlRepository';
import { createAuthService } from './auth/service';
import { createCatalogRouter } from './catalog/routes';
import { createPosRouter } from './pos/routes';

export interface ApiAppOptions {
  pool: Pool;
  accessSecret: string;
  refreshSecret: string;
  bootstrapToken: string;
  env?: NodeJS.ProcessEnv;
}

export function createApiApp({ pool, accessSecret, refreshSecret, bootstrapToken, env = process.env }: ApiAppOptions): Express {
  const app = express();
  const allowedOrigins = new Set(
    (env.API_CORS_ORIGINS || '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean)
  );

  app.disable('x-powered-by');
  if (env.API_TRUST_PROXY === 'true') app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Authorization', 'Content-Type', 'X-Correlation-Id', 'X-Terminal-Id'],
      maxAge: 600,
    })
  );
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 300,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { ok: false, code: 'RATE_LIMITED', error: 'Trop de requêtes.' },
    })
  );
  app.use(express.json({ limit: '1mb', strict: true }));
  if (env.NODE_ENV !== 'test') {
    app.use(pinoHttp({ redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers.x-bootstrap-token'] }));
  }

  app.get('/api/v1/health', async (_req, res, next) => {
    try {
      await pool.execute('SELECT 1');
      res.status(200).json({ ok: true, service: 'arcada-pos-api' });
    } catch (error) {
      next(error);
    }
  });

  const authService = createAuthService({
    repository: createMysqlAuthRepository(pool),
    accessSecret,
    refreshSecret,
  });
  app.use('/api/v1/auth', createBootstrapRouter(pool, bootstrapToken));
  app.use('/api/v1/auth', createAuthRouter(authService));
  app.use('/api/v1/catalog', createCatalogRouter(pool, authService));
  app.use('/api/v1/pos', createPosRouter(pool, authService));

  app.use((_req, res) => {
    res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Route introuvable.' });
  });

  const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    const status = Number.isInteger(error?.status) ? error.status : 500;
    if (status >= 500) {
      res.status(status).json({
        ok: false,
        code: 'INTERNAL_ERROR',
        error: 'Une erreur interne est survenue.',
      });
      return;
    }
    res.status(status).json({
      ok: false,
      code: error?.code || 'REQUEST_ERROR',
      error: error?.expose ? error.message : 'Requête invalide.',
    });
  };
  app.use(errorHandler);

  return app;
}
