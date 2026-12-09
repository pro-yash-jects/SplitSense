import express from 'express';
import {
  addMemberSchema,
  createExpenseSchema,
  createGroupSchema,
  createRecurringSchema,
  createSettlementSchema,
  EXPENSE_CATEGORIES,
  joinGroupSchema,
  RECURRING_FREQUENCIES,
  SETTLEMENT_METHODS,
  updateExpenseSchema,
  updateGroupSchema,
  updateMemberRoleSchema,
  updateRecurringSchema,
} from '../validation/schemas.js';
import { SPLIT_TYPES, SUPPORTED_CURRENCIES } from '../domain/money.js';
import { GROUP_ROLES } from '../services/authorization.js';
import { formatZodError, ValidationError } from '../middleware/errorHandler.js';
import { buildOpenApiSpec } from '../docs/openapi.js';

function parsePositiveInt(raw, label = 'id') {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new ValidationError(`Invalid ${label}: "${raw}". Must be a positive integer.`);
  }
  return num;
}

function validateBody(schema, body) {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    throw formatZodError(result.error);
  }
  return result.data;
}

export function createV1Router(groupService, { requireAuth, idempotencyGuard, seedDemo }) {
  const router = express.Router();
  const openApiSpec = buildOpenApiSpec();

  router.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      version: '2.1.0',
      database: 'sqlite',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/openapi.json', (req, res) => {
    res.json(openApiSpec);
  });

  router.get('/metadata', (req, res) => {
    res.json({
      currencies: Object.values(SUPPORTED_CURRENCIES),
      categories: EXPENSE_CATEGORIES,
      splitTypes: SPLIT_TYPES,
      settlementMethods: SETTLEMENT_METHODS,
      roles: GROUP_ROLES,
      recurringFrequencies: RECURRING_FREQUENCIES,
      presets: groupService.listPresets(),
      demoEnabled: Boolean(seedDemo),
    });
  });

  router.get('/presets', (req, res) => {
    res.json({ presets: groupService.listPresets() });
  });

  // Protected Group & Ledger Endpoints
  router.get('/groups', requireAuth, (req, res) => {
    const groups = groupService.listGroups(req.user.id);
    res.json({ groups });
  });

  router.post('/groups', requireAuth, (req, res) => {
    const payload = validateBody(createGroupSchema, req.body);
    const dashboard = groupService.createGroup(payload, req.user);
    res.status(201).json(dashboard);
  });

  router.post('/groups/join', requireAuth, (req, res) => {
    const payload = validateBody(joinGroupSchema, req.body);
    const dashboard = groupService.joinGroupByInviteCode(payload.inviteCode, req.user);
    res.json(dashboard);
  });

  router.get('/groups/:groupId', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const dashboard = groupService.getGroupDashboard(groupId, req.user.id);
    res.json(dashboard);
  });

  router.patch('/groups/:groupId', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const payload = validateBody(updateGroupSchema, req.body);
    const dashboard = groupService.updateGroup(groupId, payload, req.user.id);
    res.json(dashboard);
  });

  router.delete('/groups/:groupId', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    groupService.deleteGroup(groupId, req.user.id);
    res.status(204).send();
  });

  router.post('/groups/:groupId/invite-code', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const dashboard = groupService.rotateInviteCode(groupId, req.user.id);
    res.json(dashboard);
  });

  router.get('/groups/:groupId/export.csv', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const { filename, csv } = groupService.exportGroupCsv(groupId, req.user.id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  });

  // Members & Roles
  router.post('/groups/:groupId/members', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const payload = validateBody(addMemberSchema, req.body);
    const member = groupService.addMember(groupId, payload, req.user.id);
    const dashboard = groupService.getGroupDashboard(groupId, req.user.id);
    res.status(201).json({ member, dashboard });
  });

  router.patch('/groups/:groupId/members/:memberId', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const memberId = parsePositiveInt(req.params.memberId, 'memberId');
    const payload = validateBody(updateMemberRoleSchema, req.body);
    const member = groupService.updateMemberRole(groupId, memberId, payload, req.user.id);
    const dashboard = groupService.getGroupDashboard(groupId, req.user.id);
    res.json({ member, dashboard });
  });

  router.delete('/groups/:groupId/members/:memberId', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const memberId = parsePositiveInt(req.params.memberId, 'memberId');
    groupService.removeMember(groupId, memberId, req.user.id);
    const dashboard = groupService.getGroupDashboard(groupId, req.user.id);
    res.json({ dashboard });
  });

  // Expenses (with Idempotency-Key support on POST)
  router.post('/groups/:groupId/expenses', requireAuth, idempotencyGuard, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const payload = validateBody(createExpenseSchema, req.body);
    const expense = groupService.createExpense(groupId, payload, req.user.id);
    const dashboard = groupService.getGroupDashboard(groupId, req.user.id);
    res.status(201).json({ expense, dashboard });
  });

  router.patch('/groups/:groupId/expenses/:expenseId', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const expenseId = parsePositiveInt(req.params.expenseId, 'expenseId');
    const payload = validateBody(updateExpenseSchema, req.body);
    const expense = groupService.updateExpense(groupId, expenseId, payload, req.user.id);
    const dashboard = groupService.getGroupDashboard(groupId, req.user.id);
    res.json({ expense, dashboard });
  });

  router.delete('/groups/:groupId/expenses/:expenseId', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const expenseId = parsePositiveInt(req.params.expenseId, 'expenseId');
    groupService.deleteExpense(groupId, expenseId, req.user.id);
    const dashboard = groupService.getGroupDashboard(groupId, req.user.id);
    res.json({ dashboard });
  });

  // Settlements (with Idempotency-Key support on POST)
  router.post('/groups/:groupId/settlements', requireAuth, idempotencyGuard, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const payload = validateBody(createSettlementSchema, req.body);
    const settlement = groupService.createSettlement(groupId, payload, req.user.id);
    const dashboard = groupService.getGroupDashboard(groupId, req.user.id);
    res.status(201).json({ settlement, dashboard });
  });

  router.delete('/groups/:groupId/settlements/:settlementId', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const settlementId = parsePositiveInt(req.params.settlementId, 'settlementId');
    groupService.deleteSettlement(groupId, settlementId, req.user.id);
    const dashboard = groupService.getGroupDashboard(groupId, req.user.id);
    res.json({ dashboard });
  });

  // Recurring Expenses
  router.post('/groups/:groupId/recurring', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const payload = validateBody(createRecurringSchema, req.body);
    const recurring = groupService.createRecurring(groupId, payload, req.user.id);
    const dashboard = groupService.getGroupDashboard(groupId, req.user.id);
    res.status(201).json({ recurring, dashboard });
  });

  router.patch('/groups/:groupId/recurring/:recurringId', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const recurringId = parsePositiveInt(req.params.recurringId, 'recurringId');
    const payload = validateBody(updateRecurringSchema, req.body);
    const recurring = groupService.updateRecurring(groupId, recurringId, payload, req.user.id);
    const dashboard = groupService.getGroupDashboard(groupId, req.user.id);
    res.json({ recurring, dashboard });
  });

  router.delete('/groups/:groupId/recurring/:recurringId', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const recurringId = parsePositiveInt(req.params.recurringId, 'recurringId');
    groupService.deleteRecurring(groupId, recurringId, req.user.id);
    const dashboard = groupService.getGroupDashboard(groupId, req.user.id);
    res.json({ dashboard });
  });

  router.post('/groups/:groupId/recurring/:recurringId/trigger', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const recurringId = parsePositiveInt(req.params.recurringId, 'recurringId');
    const expense = groupService.triggerRecurring(groupId, recurringId, req.user.id);
    const dashboard = groupService.getGroupDashboard(groupId, req.user.id);
    res.status(201).json({ expense, dashboard });
  });

  router.post('/groups/:groupId/recurring/process-due', requireAuth, (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const result = groupService.processDueRecurring(groupId, req.user.id);
    const dashboard = groupService.getGroupDashboard(groupId, req.user.id);
    res.json({ ...result, dashboard });
  });

  return router;
}
