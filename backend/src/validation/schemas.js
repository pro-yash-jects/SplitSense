import { z } from 'zod';
import { SPLIT_TYPES, SUPPORTED_CURRENCIES } from '../domain/money.js';
import { GROUP_ROLES } from '../services/authorization.js';

export const EXPENSE_CATEGORIES = [
  'Food & Dining',
  'Travel & Transit',
  'Lodging',
  'Utilities & Rent',
  'Entertainment',
  'Groceries',
  'Shopping',
  'Other',
];

export const SETTLEMENT_METHODS = [
  'Cash',
  'Bank Transfer',
  'UPI',
  'Card',
  'PayPal / Venmo',
  'Other',
];

export const RECURRING_FREQUENCIES = ['weekly', 'biweekly', 'monthly'];

const currencyKeys = Object.keys(SUPPORTED_CURRENCIES);

export const registerSchema = z.object({
  name: z.string().trim().min(1, 'Full name is required').max(60, 'Name is too long'),
  email: z.string().trim().email('Enter a valid email address').max(120).toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password is too long'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const demoLoginSchema = z.object({
  account: z.enum(['aarav', 'maya']).optional().default('aarav'),
});

export const createGroupSchema = z.object({
  name: z.string().trim().min(1, 'Group name is required').max(80, 'Group name is too long'),
  description: z.string().trim().max(300).optional().default(''),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .refine((val) => currencyKeys.includes(val), {
      message: `Currency must be one of: ${currencyKeys.join(', ')}`,
    })
    .optional()
    .default('USD'),
  preset: z.string().trim().optional(),
});

export const updateGroupSchema = z
  .object({
    name: z.string().trim().min(1, 'Group name cannot be empty').max(80).optional(),
    description: z.string().trim().max(300).optional(),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .refine((val) => currencyKeys.includes(val), {
        message: `Currency must be one of: ${currencyKeys.join(', ')}`,
      })
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const joinGroupSchema = z.object({
  inviteCode: z.string().trim().min(4, 'Invite code is required').max(32).toUpperCase(),
});

export const addMemberSchema = z.object({
  name: z.string().trim().min(1, 'Member name is required').max(50, 'Member name is too long'),
  email: z
    .union([z.string().trim().email('Invalid email address').toLowerCase(), z.literal('')])
    .optional(),
  role: z.enum(['admin', 'member', 'viewer']).optional().default('member'),
  avatarColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Invalid hex color')
    .optional(),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(GROUP_ROLES),
});

const splitItemSchema = z.object({
  memberId: z.coerce.number().int().positive(),
  amountCents: z.number().int().nonnegative().optional(),
  amount: z.number().nonnegative().optional(),
  value: z.number().nonnegative().optional(),
});

export const createExpenseSchema = z
  .object({
    paidByMemberId: z.coerce.number().int().positive('Payer is required'),
    amount: z.number().positive('Amount must be greater than zero').max(1_000_000_000).optional(),
    amountCents: z
      .number()
      .int()
      .positive('Amount must be greater than zero')
      .max(100_000_000_000)
      .optional(),
    description: z
      .string()
      .trim()
      .min(1, 'Description is required')
      .max(160, 'Description cannot exceed 160 characters'),
    notes: z.string().trim().max(300).optional().default(''),
    category: z.enum(EXPENSE_CATEGORIES).optional().default('Other'),
    splitType: z.enum(SPLIT_TYPES).optional().default('equal'),
    participantIds: z.array(z.coerce.number().int().positive()).optional(),
    splits: z.array(splitItemSchema).optional(),
    incurredAt: z.string().trim().optional(),
  })
  .refine((data) => data.amount !== undefined || data.amountCents !== undefined, {
    message: 'Either amount or amountCents is required',
    path: ['amount'],
  });

export const updateExpenseSchema = createExpenseSchema;

export const createSettlementSchema = z
  .object({
    fromMemberId: z.coerce.number().int().positive('Payer is required'),
    toMemberId: z.coerce.number().int().positive('Recipient is required'),
    amount: z
      .number()
      .positive('Settlement amount must be greater than zero')
      .max(1_000_000_000)
      .optional(),
    amountCents: z
      .number()
      .int()
      .positive('Settlement amount must be greater than zero')
      .max(100_000_000_000)
      .optional(),
    method: z.enum(SETTLEMENT_METHODS).optional().default('Other'),
    note: z.string().trim().max(200).optional().default(''),
    settledAt: z.string().trim().optional(),
  })
  .refine((data) => data.amount !== undefined || data.amountCents !== undefined, {
    message: 'Either amount or amountCents is required',
    path: ['amount'],
  })
  .refine((data) => data.fromMemberId !== data.toMemberId, {
    message: 'Payer and recipient must be different members',
    path: ['toMemberId'],
  });

export const createRecurringSchema = z
  .object({
    paidByMemberId: z.coerce.number().int().positive('Payer is required'),
    amount: z.number().positive('Amount must be greater than zero').max(1_000_000_000).optional(),
    amountCents: z
      .number()
      .int()
      .positive('Amount must be greater than zero')
      .max(100_000_000_000)
      .optional(),
    description: z.string().trim().min(1, 'Description is required').max(160),
    category: z.enum(EXPENSE_CATEGORIES).optional().default('Utilities & Rent'),
    splitType: z.enum(SPLIT_TYPES).optional().default('equal'),
    participantIds: z.array(z.coerce.number().int().positive()).optional(),
    splits: z.array(splitItemSchema).optional(),
    frequency: z.enum(RECURRING_FREQUENCIES),
    nextDueAt: z.string().trim().optional(),
  })
  .refine((data) => data.amount !== undefined || data.amountCents !== undefined, {
    message: 'Either amount or amountCents is required',
    path: ['amount'],
  });

export const updateRecurringSchema = z
  .object({
    active: z.boolean().optional(),
    frequency: z.enum(RECURRING_FREQUENCIES).optional(),
    nextDueAt: z.string().trim().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
  });

export const legacyMemberSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(50),
});

export const legacyExpenseSchema = z.object({
  paidBy: z.string().trim().min(1, 'paidBy is required'),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  description: z.string().trim().max(160).optional().default('Shared expense'),
});
