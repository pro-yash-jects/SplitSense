import {
  EXPENSE_CATEGORIES,
  RECURRING_FREQUENCIES,
  SETTLEMENT_METHODS,
} from '../validation/schemas.js';
import { SPLIT_TYPES, SUPPORTED_CURRENCIES } from '../domain/money.js';
import { GROUP_ROLES } from '../services/authorization.js';

export function buildOpenApiSpec() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'SplitSense Ledger & Debt Simplification API',
      version: '2.1.0',
      description:
        'Authenticated, RBAC-protected group expense splitting API using SQLite (WAL), integer minor-unit arithmetic, Idempotency-Key protection, recurring bills, and optimal Minimum Cash Flow debt simplification.',
    },
    servers: [{ url: '/api/v1', description: 'API v1' }],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        cookieAuth: { type: 'apiKey', in: 'cookie', name: 'splitsense_token' },
      },
    },
    security: [{ bearerAuth: [] }, { cookieAuth: [] }],
    paths: {
      '/health': {
        get: { summary: 'Health check', security: [], responses: { 200: { description: 'OK' } } },
      },
      '/auth/register': {
        post: { summary: 'Register user account (scrypt password hash + JWT)', security: [], responses: { 201: { description: 'Registered' } } },
      },
      '/auth/login': {
        post: { summary: 'Sign in with email & password', security: [], responses: { 200: { description: 'Authenticated' } } },
      },
      '/auth/demo': {
        post: { summary: 'Sign in as a seeded demo persona (aarav or maya)', security: [], responses: { 200: { description: 'Authenticated' } } },
      },
      '/auth/me': {
        get: { summary: 'Get active authenticated user session', security: [], responses: { 200: { description: 'Session state' } } },
      },
      '/auth/logout': {
        post: { summary: 'Clear authentication cookie', security: [], responses: { 204: { description: 'Signed out' } } },
      },
      '/groups': {
        get: { summary: 'List groups the authenticated user belongs to', responses: { 200: { description: 'Groups list' }, 401: { description: 'Unauthorized' } } },
        post: {
          summary: 'Create expense group or instantiate a demo preset',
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
      '/groups/join': {
        post: { summary: 'Join an existing group using its invite code', responses: { 200: { description: 'Joined group dashboard' } } },
      },
      '/groups/{groupId}': {
        get: { summary: 'Get full group dashboard (RBAC member scoped)', parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }], responses: { 200: { description: 'Dashboard' }, 403: { description: 'Forbidden' } } },
        patch: { summary: 'Update group metadata (owner/admin only)', parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }], responses: { 200: { description: 'Updated' } } },
        delete: { summary: 'Delete group (owner only)', parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }], responses: { 204: { description: 'Deleted' } } },
      },
      '/groups/{groupId}/invite-code': {
        post: { summary: 'Rotate group invite code (owner/admin only)', parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }], responses: { 200: { description: 'Rotated' } } },
      },
      '/groups/{groupId}/export.csv': {
        get: { summary: 'Export ledger as RFC 4180 CSV', parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }], responses: { 200: { description: 'CSV' } } },
      },
      '/groups/{groupId}/members': {
        post: {
          summary: 'Add guest or linked user to group (owner/admin only)',
          parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { 201: { description: 'Added' } },
        },
      },
      '/groups/{groupId}/members/{memberId}': {
        patch: {
          summary: 'Update member RBAC role',
          parameters: [
            { name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } },
            { name: 'memberId', in: 'path', required: true, schema: { type: 'integer' } },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { type: 'object', required: ['role'], properties: { role: { type: 'string', enum: GROUP_ROLES } } },
              },
            },
          },
          responses: { 200: { description: 'Role updated' } },
        },
        delete: {
          summary: 'Remove unreferenced member (owner/admin only)',
          parameters: [
            { name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } },
            { name: 'memberId', in: 'path', required: true, schema: { type: 'integer' } },
          ],
          responses: { 200: { description: 'Removed' }, 409: { description: 'Member referenced in ledger' } },
        },
      },
      '/groups/{groupId}/expenses': {
        post: {
          summary: 'Create expense (supports Idempotency-Key header)',
          parameters: [
            { name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } },
            { name: 'Idempotency-Key', in: 'header', required: false, schema: { type: 'string' } },
          ],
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
                    description: { type: 'string' },
                    notes: { type: 'string' },
                    category: { type: 'string', enum: EXPENSE_CATEGORIES },
                    splitType: { type: 'string', enum: SPLIT_TYPES },
                  },
                },
              },
            },
          },
          responses: { 201: { description: 'Created' } },
        },
      },
      '/groups/{groupId}/expenses/{expenseId}': {
        patch: { summary: 'Update expense (owner/admin or creator/payer)', parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }, { name: 'expenseId', in: 'path', required: true, schema: { type: 'integer' } }], responses: { 200: { description: 'Updated' }, 403: { description: 'Forbidden' } } },
        delete: { summary: 'Delete expense (owner/admin or creator/payer)', parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }, { name: 'expenseId', in: 'path', required: true, schema: { type: 'integer' } }], responses: { 200: { description: 'Deleted' }, 403: { description: 'Forbidden' } } },
      },
      '/groups/{groupId}/settlements': {
        post: {
          summary: 'Record settlement (supports Idempotency-Key header)',
          parameters: [
            { name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } },
            { name: 'Idempotency-Key', in: 'header', required: false, schema: { type: 'string' } },
          ],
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
                    method: { type: 'string', enum: SETTLEMENT_METHODS },
                    note: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { 201: { description: 'Recorded' } },
        },
      },
      '/groups/{groupId}/recurring': {
        post: {
          summary: 'Create recurring shared bill schedule',
          parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['paidByMemberId', 'description', 'frequency'],
                  properties: { frequency: { type: 'string', enum: RECURRING_FREQUENCIES } },
                },
              },
            },
          },
          responses: { 201: { description: 'Schedule created' } },
        },
      },
      '/groups/{groupId}/recurring/{recurringId}/trigger': {
        post: { summary: 'Post recurring bill occurrence immediately and advance due date', parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }, { name: 'recurringId', in: 'path', required: true, schema: { type: 'integer' } }], responses: { 201: { description: 'Posted' } } },
      },
      '/groups/{groupId}/recurring/process-due': {
        post: { summary: 'Post all active recurring bills currently due', parameters: [{ name: 'groupId', in: 'path', required: true, schema: { type: 'integer' } }], responses: { 200: { description: 'Processed' } } },
      },
    },
  };
}
