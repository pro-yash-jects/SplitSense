import express from 'express';
import cors from 'cors';
import { loadConfig } from './config/env.js';
import { initDatabase } from './db/database.js';
import { LedgerRepository } from './repositories/ledgerRepository.js';
import { AuthService } from './services/authService.js';
import { GroupService } from './services/groupService.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createRateLimiter } from './middleware/rateLimiter.js';
import { securityHeaders } from './middleware/securityHeaders.js';
import { createIdempotencyMiddleware } from './middleware/idempotency.js';
import { createAuthRouter } from './routes/auth.js';
import { createV1Router } from './routes/v1.js';
import { createLegacyRouter } from './routes/legacy.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export function createApp(overrides = {}) {
  const config = loadConfig(overrides);
  const db = initDatabase(config.dbPath);
  const repo = new LedgerRepository(db);
  const authService = new AuthService(repo, {
    jwtSecret: config.jwtSecret,
    seedDemo: config.seedDemo,
  });
  const groupService = new GroupService(repo);

  if (config.seedDemo) {
    groupService.ensureDemoSeeded(authService);
  }

  const { attachUser, requireAuth } = createAuthMiddleware({
    jwtSecret: config.jwtSecret,
    repo,
  });

  const authRateLimiter = createRateLimiter({
    windowMs: overrides.rateLimitWindowMs ?? 60_000,
    maxRequests: overrides.rateLimitMax ?? 30,
    enabled: overrides.rateLimitEnabled ?? true,
  });

  const idempotencyGuard = createIdempotencyMiddleware(repo);

  const app = express();

  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || config.allowedOrigins.length === 0) {
          return callback(null, true);
        }
        if (config.allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(attachUser);

  app.get('/', (req, res) => {
    res.json({
      name: 'SplitSense API',
      version: '2.1.0',
      docs: '/api/v1/openapi.json',
      health: '/api/v1/health',
    });
  });

  app.use(
    '/api/v1/auth',
    createAuthRouter(authService, {
      cookieSecure: config.cookieSecure,
      authRateLimiter,
      seedDemo: config.seedDemo,
    }),
  );
  app.use(
    '/api/v1',
    createV1Router(groupService, {
      requireAuth,
      idempotencyGuard,
      seedDemo: config.seedDemo,
    }),
  );
  app.use('/', createLegacyRouter(groupService, { requireAuth }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, db, config, authService, groupService };
}
