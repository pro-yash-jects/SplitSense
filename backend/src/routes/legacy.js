import express from 'express';
import { legacyExpenseSchema, legacyMemberSchema } from '../validation/schemas.js';
import { formatZodError } from '../middleware/errorHandler.js';

/**
 * Backward-compatible endpoints matching the original SplitSense v1 contract.
 * Secured with authentication and scoped to the caller's primary workspace.
 */
export function createLegacyRouter(groupService, { requireAuth }) {
  const router = express.Router();

  router.get('/members', requireAuth, (req, res) => {
    res.json(groupService.legacyGetMembers(req.user));
  });

  router.post('/members', requireAuth, (req, res) => {
    const parsed = legacyMemberSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw formatZodError(parsed.error);
    const members = groupService.legacyAddMember(parsed.data.name, req.user);
    res.status(201).json({ message: 'Member added', members });
  });

  router.get('/expenses', requireAuth, (req, res) => {
    res.json(groupService.legacyGetExpenses(req.user));
  });

  router.post('/expenses', requireAuth, (req, res) => {
    const parsed = legacyExpenseSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw formatZodError(parsed.error);
    const expense = groupService.legacyAddExpense(parsed.data, req.user);
    res.status(201).json({ message: 'Expense added and debts updated', expense });
  });

  router.get('/debts', requireAuth, (req, res) => {
    res.json(groupService.legacyGetDebts(req.user));
  });

  router.get('/debts/:memberName', requireAuth, (req, res) => {
    res.json(groupService.legacyGetDebts(req.user, req.params.memberName));
  });

  return router;
}
