import { z } from 'zod';
import { SPLIT_TYPES, SUPPORTED_CURRENCIES } from '../domain/money.js';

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

const currencyKeys = Object.keys(SUPPORTED_CURRENCIES);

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

export const addMemberSchema = z.object({
  name: z.string().trim().min(1, 'Member name is required').max(50, 'Member name is too long'),
  avatarColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Invalid hex color')
    .optional(),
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
    amountCents: z.number().int().positive('Amount must be greater than zero').max(100_000_000_000).optional(),
    description: z
      .string()
      .trim()
      .min(1, 'Description is required')
      .max(160, 'Description cannot exceed 160 characters'),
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
    amount: z.number().positive('Settlement amount must be greater than zero').max(1_000_000_000).optional(),
    amountCents: z.number().int().positive('Settlement amount must be greater than zero').max(100_000_000_000).optional(),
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

export const legacyMemberSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(50),
});

export const legacyExpenseSchema = z.object({
  paidBy: z.string().trim().min(1, 'paidBy is required'),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  description: z.string().trim().max(160).optional().default('Shared expense'),
});
