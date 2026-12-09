import express from 'express';
import { legacyExpenseSchema, legacyMemberSchema } from '../validation/schemas.js';
import { formatZodError } from '../middleware/errorHandler.js';

/**
 * Backward-compatible endpoints matching the original SplitSense v1 contract.
 * Backed by the SQLite default group and optimal debt simplifier.
 */
export function createLegacyRouter(groupService) {
  const router = express.Router();

  router.get('/members', (req, res) => {
    res.json(groupService.legacyGetMembers());
  });

  router.post('/members', (req, res) => {
    const parsed = legacyMemberSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw formatZodError(parsed.error);
    const members = groupService.legacyAddMember(parsed.data.name);
    res.status(201).json({ message: 'Member added', members });
  });

  router.get('/expenses', (req, res) => {
    res.json(groupService.legacyGetExpenses());
  });

  router.post('/expenses', (req, res) => {
    const parsed = legacyExpenseSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw formatZodError(parsed.error);
    const expense = groupService.legacyAddExpense(parsed.data);
    res.status(201).json({ message: 'Expense added and debts updated', expense });
  });

  router.get('/debts', (req, res) => {
    res.json(groupService.legacyGetDebts());
  });

  router.get('/debts/:memberName', (req, res) => {
    res.json(groupService.legacyGetDebts(req.params.memberName));
  });

  return router;
}
