import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { ERROR_CODES } from '@solve/shared';
import { getRuntimeConfig } from './config/env.js';
import { createD1Database, type AppDatabase } from './db/client.js';
import { authMiddleware } from './middleware/auth.js';
import { rateLimitMiddleware, turnstileMiddleware } from './middleware/security.js';
import { authRoutes } from './routes/auth.js';
import { disputeRoutes } from './routes/disputes.js';
import { projectRoutes } from './routes/projects.js';
import { seoRoutes } from './routes/seo.js';
import { storageRoutes } from './routes/storage.js';
import { walletRoutes } from './routes/wallet.js';
import { createEmailService, type EmailService } from './services/email.js';
import { createPaymentProvider, type PaymentProvider } from './services/payment.js';
import { createStorageService, type StorageService } from './services/storage.js';
import type { AppEnv, AppRuntimeConfig } from './types.js';

export interface AppOverrides {
  db?: AppDatabase;
  storage?: StorageService;
  payment?: PaymentProvider;
  email?: EmailService;
  config?: AppRuntimeConfig;
}

export function createApp(overrides: AppOverrides = {}) {
  const app = new Hono<AppEnv>();

  app.use(
    '*',
    cors({
      origin: '*',
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
    }),
  );

  app.use('*', async (c, next) => {
    const runtimeConfig = overrides.config ?? getRuntimeConfig(c.env ?? {});
    const db = overrides.db ?? createD1Database(c.env.DB);
    const storage = overrides.storage ?? createStorageService(db, c.env?.STORAGE);
    const payment =
      overrides.payment ??
      createPaymentProvider(
        runtimeConfig.airwallexClientId,
        runtimeConfig.airwallexApiKey,
        runtimeConfig.airwallexEnv,
      );
    const email = overrides.email ?? createEmailService(runtimeConfig.resendApiKey, runtimeConfig.emailFrom);

    c.set('config', runtimeConfig);
    c.set('db', db);
    c.set('storage', storage);
    c.set('payment', payment);
    c.set('email', email);
    await next();
  });

  app.use('/api/*', authMiddleware);
  app.use(
    '/api/auth/*',
    rateLimitMiddleware({ keyPrefix: 'auth', maxRequests: 60, windowMs: 60_000 }),
  );
  app.use(
    '/api/projects/:id/bids',
    rateLimitMiddleware({ keyPrefix: 'bids', maxRequests: 30, windowMs: 60_000 }),
  );
  app.use(
    '/api/storage/upload',
    rateLimitMiddleware({ keyPrefix: 'upload', maxRequests: 30, windowMs: 60_000 }),
  );
  app.use('/api/auth/register', turnstileMiddleware);
  app.use('/api/auth/forgot-password', turnstileMiddleware);

  app.get('/api/health', (c) => {
    return c.json({ ok: true, service: 'solve-api' });
  });

  app.route('/', seoRoutes);
  app.route('/api/auth', authRoutes);
  app.route('/api', projectRoutes);
  app.route('/api', disputeRoutes);
  app.route('/api', walletRoutes);
  app.route('/api', storageRoutes);

  app.onError((err, c) => {
    console.error('Unhandled API error:', err);
    return c.json(
      {
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: err.message || 'Internal server error',
        },
      },
      500,
    );
  });

  return app;
}
