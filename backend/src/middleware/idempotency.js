import { hashPayload } from '../security/authCrypto.js';
import { ConflictError } from './errorHandler.js';

/**
 * Supports RFC-style Idempotency-Key headers on financial mutation endpoints
 * (POST /expenses, POST /settlements) to prevent duplicate entries on network retries.
 */
export function createIdempotencyMiddleware(repo) {
  return function idempotencyGuard(req, res, next) {
    const rawKey = req.headers['idempotency-key'];
    if (!rawKey || !req.user) {
      return next();
    }

    const key = String(rawKey).trim().slice(0, 128);
    if (!key) return next();

    const pathKey = req.originalUrl.split('?')[0];
    const requestHash = hashPayload(req.body);
    const existing = repo.getIdempotencyRecord(req.user.id, req.method, pathKey, key);

    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new ConflictError('Idempotency-Key already used with a different request payload.');
      }
      res.setHeader('X-Idempotency-Replayed', 'true');
      return res.status(existing.statusCode).json(JSON.parse(existing.responseBody));
    }

    const originalJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        try {
          repo.saveIdempotencyRecord({
            userId: req.user.id,
            method: req.method,
            path: pathKey,
            key,
            requestHash,
            statusCode: res.statusCode,
            responseBody: JSON.stringify(body),
          });
        } catch {
          // Non-fatal if concurrent duplicate write occurred
        }
      }
      return originalJson(body);
    };

    return next();
  };
}
