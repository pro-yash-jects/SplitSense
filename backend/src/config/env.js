import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '../..');

export function loadConfig(overrides = {}) {
  const port = Number(overrides.port ?? process.env.PORT ?? 3001);
  const rawOrigins = overrides.frontendOrigin ?? process.env.FRONTEND ?? '';
  const allowedOrigins = rawOrigins
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const dbPath =
    overrides.dbPath ??
    process.env.DB_PATH ??
    path.join(backendRoot, 'data', 'splitsense.sqlite');

  const seedDemo =
    overrides.seedDemo ??
    (process.env.SEED_DEMO !== undefined
      ? process.env.SEED_DEMO !== 'false'
      : process.env.NODE_ENV !== 'test');

  return {
    port: Number.isFinite(port) && port > 0 ? port : 3001,
    allowedOrigins,
    dbPath,
    seedDemo,
    nodeEnv: process.env.NODE_ENV || 'development',
  };
}
