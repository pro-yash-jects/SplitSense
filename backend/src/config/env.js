import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '../..');

function resolveJwtSecret(dbPath, explicitSecret) {
  if (explicitSecret) return explicitSecret;
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (dbPath === ':memory:') {
    return 'splitsense-test-secret-key-do-not-use-in-prod';
  }
  // Persist a local dev secret beside the SQLite file so sessions survive --watch restarts
  const dir = path.dirname(dbPath);
  const secretPath = path.join(dir, '.jwt-secret');
  try {
    if (fs.existsSync(secretPath)) {
      return fs.readFileSync(secretPath, 'utf8').trim();
    }
    fs.mkdirSync(dir, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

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

  const jwtSecret = resolveJwtSecret(dbPath, overrides.jwtSecret);
  const cookieSecure =
    overrides.cookieSecure ?? process.env.COOKIE_SECURE === 'true';

  return {
    port: Number.isFinite(port) && port > 0 ? port : 3001,
    allowedOrigins,
    dbPath,
    seedDemo,
    jwtSecret,
    cookieSecure,
    nodeEnv: process.env.NODE_ENV || 'development',
  };
}
