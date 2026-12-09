import { extractAuthToken, verifyJwt } from '../security/authCrypto.js';
import { UnauthorizedError } from './errorHandler.js';

export function createAuthMiddleware({ jwtSecret, repo }) {
  function attachUser(req, res, next) {
    const token = extractAuthToken(req);
    if (!token) {
      req.user = null;
      return next();
    }

    const payload = verifyJwt(token, jwtSecret);
    if (!payload || !payload.sub) {
      req.user = null;
      return next();
    }

    const user = repo.getUserById(Number(payload.sub));
    req.user = user || null;
    return next();
  }

  function requireAuth(req, res, next) {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required. Please sign in.');
    }
    return next();
  }

  return { attachUser, requireAuth };
}
