import express from 'express';
import { demoLoginSchema, loginSchema, registerSchema } from '../validation/schemas.js';
import { formatZodError } from '../middleware/errorHandler.js';
import { clearAuthCookie, setAuthCookie } from '../security/authCrypto.js';
import { DEMO_ACCOUNTS, sanitizeUser } from '../services/authService.js';

function validateBody(schema, body) {
  const result = schema.safeParse(body ?? {});
  if (!result.success) throw formatZodError(result.error);
  return result.data;
}

export function createAuthRouter(authService, { cookieSecure = false, authRateLimiter, seedDemo = false }) {
  const router = express.Router();

  router.get('/me', (req, res) => {
    res.json({
      user: sanitizeUser(req.user),
      demoEnabled: Boolean(seedDemo),
      demoAccounts: seedDemo
        ? Object.entries(DEMO_ACCOUNTS).map(([key, acc]) => ({
            key,
            name: acc.name,
            email: acc.email,
            roleLabel: acc.roleLabel,
          }))
        : [],
    });
  });

  router.post('/register', authRateLimiter, (req, res) => {
    const payload = validateBody(registerSchema, req.body);
    const { user, token } = authService.register(payload);
    setAuthCookie(res, token, { secure: cookieSecure });
    res.status(201).json({ user, token });
  });

  router.post('/login', authRateLimiter, (req, res) => {
    const payload = validateBody(loginSchema, req.body);
    const { user, token } = authService.login(payload);
    setAuthCookie(res, token, { secure: cookieSecure });
    res.json({ user, token });
  });

  router.post('/demo', (req, res) => {
    const payload = validateBody(demoLoginSchema, req.body);
    const { user, token } = authService.loginDemo(payload.account);
    setAuthCookie(res, token, { secure: cookieSecure });
    res.json({ user, token });
  });

  router.post('/logout', (req, res) => {
    clearAuthCookie(res, { secure: cookieSecure });
    res.status(204).send();
  });

  return router;
}
