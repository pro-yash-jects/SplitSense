import { RateLimitError } from './errorHandler.js';

/**
 * In-memory sliding window rate limiter for sensitive auth endpoints.
 */
export function createRateLimiter({ windowMs = 60_000, maxRequests = 30, enabled = true } = {}) {
  const hits = new Map();

  return function rateLimit(req, res, next) {
    if (!enabled) return next();

    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const existing = (hits.get(key) || []).filter((ts) => now - ts < windowMs);

    if (existing.length >= maxRequests) {
      const oldest = existing[0];
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      throw new RateLimitError(`Too many requests. Retry in ${retryAfterSec}s.`);
    }

    existing.push(now);
    hits.set(key, existing);

    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - existing.length)));
    return next();
  };
}
