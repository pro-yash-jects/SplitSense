import express from 'express';
import {
  addMemberSchema,
  createExpenseSchema,
  createGroupSchema,
  createSettlementSchema,
  EXPENSE_CATEGORIES,
  SETTLEMENT_METHODS,
  updateExpenseSchema,
  updateGroupSchema,
} from '../validation/schemas.js';
import { SPLIT_TYPES, SUPPORTED_CURRENCIES } from '../domain/money.js';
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

export function createV1Router(groupService) {
  const router = express.Router();
  const openApiSpec = buildOpenApiSpec();

  router.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      version: '2.0.0',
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
      presets: groupService.listPresets(),
    });
  });

  router.get('/presets', (req, res) => {
    res.json({ presets: groupService.listPresets() });
  });

  router.get('/groups', (req, res) => {
    const groups = groupService.listGroups();
    res.json({ groups });
  });

  router.post('/groups', (req, res) => {
    const payload = validateBody(createGroupSchema, req.body);
    const dashboard = groupService.createGroup(payload);
    res.status(201).json(dashboard);
  });

  router.get('/groups/:groupId', (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const dashboard = groupService.getGroupDashboard(groupId);
    res.json(dashboard);
  });

  router.patch('/groups/:groupId', (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const payload = validateBody(updateGroupSchema, req.body);
    const dashboard = groupService.updateGroup(groupId, payload);
    res.json(dashboard);
  });

  router.delete('/groups/:groupId', (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    groupService.deleteGroup(groupId);
    res.status(204).send();
  });

  router.get('/groups/:groupId/export.csv', (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const { filename, csv } = groupService.exportGroupCsv(groupId);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  });

  router.post('/groups/:groupId/members', (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const payload = validateBody(addMemberSchema, req.body);
    const member = groupService.addMember(groupId, payload);
    const dashboard = groupService.getGroupDashboard(groupId);
    res.status(201).json({ member, dashboard });
  });

  router.delete('/groups/:groupId/members/:memberId', (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const memberId = parsePositiveInt(req.params.memberId, 'memberId');
    groupService.removeMember(groupId, memberId);
    const dashboard = groupService.getGroupDashboard(groupId);
    res.json({ dashboard });
  });

  router.post('/groups/:groupId/expenses', (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const payload = validateBody(createExpenseSchema, req.body);
    const expense = groupService.createExpense(groupId, payload);
    const dashboard = groupService.getGroupDashboard(groupId);
    res.status(201).json({ expense, dashboard });
  });

  router.patch('/groups/:groupId/expenses/:expenseId', (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const expenseId = parsePositiveInt(req.params.expenseId, 'expenseId');
    const payload = validateBody(updateExpenseSchema, req.body);
    const expense = groupService.updateExpense(groupId, expenseId, payload);
    const dashboard = groupService.getGroupDashboard(groupId);
    res.json({ expense, dashboard });
  });

  router.delete('/groups/:groupId/expenses/:expenseId', (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const expenseId = parsePositiveInt(req.params.expenseId, 'expenseId');
    groupService.deleteExpense(groupId, expenseId);
    const dashboard = groupService.getGroupDashboard(groupId);
    res.json({ dashboard });
  });

  router.post('/groups/:groupId/settlements', (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const payload = validateBody(createSettlementSchema, req.body);
    const settlement = groupService.createSettlement(groupId, payload);
    const dashboard = groupService.getGroupDashboard(groupId);
    res.status(201).json({ settlement, dashboard });
  });

  router.delete('/groups/:groupId/settlements/:settlementId', (req, res) => {
    const groupId = parsePositiveInt(req.params.groupId, 'groupId');
    const settlementId = parsePositiveInt(req.params.settlementId, 'settlementId');
    groupService.deleteSettlement(groupId, settlementId);
    const dashboard = groupService.getGroupDashboard(groupId);
    res.json({ dashboard });
  });

  return router;
}
