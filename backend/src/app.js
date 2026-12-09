import express from 'express';
import cors from 'cors';
import { loadConfig } from './config/env.js';
import { initDatabase } from './db/database.js';
import { LedgerRepository } from './repositories/ledgerRepository.js';
import { GroupService } from './services/groupService.js';
import { createV1Router } from './routes/v1.js';
import { createLegacyRouter } from './routes/legacy.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export function createApp(overrides = {}) {
  const config = loadConfig(overrides);
  const db = initDatabase(config.dbPath);
  const repo = new LedgerRepository(db);
  const groupService = new GroupService(repo);

  if (config.seedDemo) {
    groupService.ensureDemoSeeded();
  }

  const app = express();

  app.disable('x-powered-by');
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
    }),
  );
  app.use(express.json({ limit: '100kb' }));

  app.get('/', (req, res) => {
    res.json({
      name: 'SplitSense API',
      version: '2.0.0',
      docs: '/api/v1/openapi.json',
      health: '/api/v1/health',
    });
  });

  app.use('/api/v1', createV1Router(groupService));
  app.use('/', createLegacyRouter(groupService));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, db, config, groupService };
}
