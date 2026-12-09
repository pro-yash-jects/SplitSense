import { EXPENSE_CATEGORIES, SETTLEMENT_METHODS } from '../validation/schemas.js';
import { SPLIT_TYPES, SUPPORTED_CURRENCIES } from '../domain/money.js';

export function buildOpenApiSpec() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'SplitSense Ledger & Debt Simplification API',
      version: '2.0.0',
      description:
        'Ledger-sourced group expense splitting API using integer minor-unit arithmetic and optimal Minimum Cash Flow debt simplification.',
    },
    servers: [{ url: '/api/v1', description: 'API v1' }],
    paths: {
      '/health': {
        get: {
          summary: 'Health check',
          responses: { 200: { description: 'Service healthy' } },
        },
      },
      '/presets': {
        get: {
          summary: 'List demo workspace presets',
          responses: { 200: { description: 'Array of available presets' } },
        },
      },
      '/groups': {
        get: {
          summary: 'List all expense groups with summary metrics',
          responses: { 200: { description: 'Groups array' } },
        },
        post: {
          summary: 'Create a new expense group or instantiate a demo preset',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['name'],
                  properties: {
                    name: { type: 'string' },
                    description: { type: 'string' },
                    currency: { type: 'string', enum: Object.keys(SUPPORTED_CURRENCIES) },
                    preset: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { 201: { description: 'Created group dashboard' } },
        },
      },
      '/groups/{groupId}': {
        get: {
          summary: 'Get full group dashboard including derived balances and simplified transfer graph',
          parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { 200: { description: 'Dashboard snapshot' }, 404: { description: 'Group not found' } },
        },
        patch: {
          summary: 'Update group metadata or currency',
          parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { 200: { description: 'Updated dashboard snapshot' } },
        },
        delete: {
          summary: 'Delete group and all associated ledger records',
          parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { 204: { description: 'Deleted' } },
        },
      },
      '/groups/{groupId}/export.csv': {
        get: {
          summary: 'Export group expenses and settlements as RFC 4180 CSV',
          parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { 200: { description: 'CSV file' } },
        },
      },
      '/groups/{groupId}/members': {
        post: {
          summary: 'Add member to group',
          parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { 201: { description: 'Member created' }, 409: { description: 'Duplicate member' } },
        },
      },
      '/groups/{groupId}/members/{memberId}': {
        delete: {
          summary: 'Remove member from group (blocked with 409 if referenced in ledger)',
          parameters: [
            { name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } },
            { name: 'memberId', in: 'path', required: true, schema: { type: 'integer' } },
          ],
          responses: { 204: { description: 'Removed' }, 409: { description: 'Member referenced by ledger' } },
        },
      },
      '/groups/{groupId}/expenses': {
        post: {
          summary: 'Create expense with equal, exact, percentage, or shares split',
          parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['paidByMemberId', 'description'],
                  properties: {
                    paidByMemberId: { type: 'integer' },
                    amount: { type: 'number' },
                    amountCents: { type: 'integer' },
                    description: { type: 'string' },
                    category: { type: 'string', enum: EXPENSE_CATEGORIES },
                    splitType: { type: 'string', enum: SPLIT_TYPES },
                    participantIds: { type: 'array', items: { type: 'integer' } },
                    splits: { type: 'array', items: { type: 'object' } },
                  },
                },
              },
            },
          },
          responses: { 201: { description: 'Created expense and recomputed dashboard' } },
        },
      },
      '/groups/{groupId}/expenses/{expenseId}': {
        patch: {
          summary: 'Edit expense and atomically recompute derived group debts',
          parameters: [
            { name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } },
            { name: 'expenseId', in: 'path', required: true, schema: { type: 'integer' } },
          ],
          responses: { 200: { description: 'Updated expense and recomputed dashboard' } },
        },
        delete: {
          summary: 'Delete expense and atomically recompute derived group debts',
          parameters: [
            { name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } },
            { name: 'expenseId', in: 'path', required: true, schema: { type: 'integer' } },
          ],
          responses: { 200: { description: 'Deleted expense and recomputed dashboard' } },
        },
      },
      '/groups/{groupId}/settlements': {
        post: {
          summary: 'Record a settlement payment between two members',
          parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['fromMemberId', 'toMemberId'],
                  properties: {
                    fromMemberId: { type: 'integer' },
                    toMemberId: { type: 'integer' },
                    amount: { type: 'number' },
                    amountCents: { type: 'integer' },
                    method: { type: 'string', enum: SETTLEMENT_METHODS },
                    note: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { 201: { description: 'Settlement recorded and recomputed dashboard' } },
        },
      },
      '/groups/{groupId}/settlements/{settlementId}': {
        delete: {
          summary: 'Revert a recorded settlement',
          parameters: [
            { name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } },
            { name: 'settlementId', in: 'path', required: true, schema: { type: 'integer' } },
          ],
          responses: { 200: { description: 'Settlement reverted and recomputed dashboard' } },
        },
      },
    },
  };
}
