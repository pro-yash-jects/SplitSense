import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App.jsx';
import { api } from '../api/client.js';

vi.mock('../api/client.js', () => ({
  api: {
    getHealth: vi.fn(),
    getMetadata: vi.fn(),
    listGroups: vi.fn(),
    getGroupDashboard: vi.fn(),
    createGroup: vi.fn(),
    updateGroup: vi.fn(),
    deleteGroup: vi.fn(),
    addMember: vi.fn(),
    removeMember: vi.fn(),
    createExpense: vi.fn(),
    updateExpense: vi.fn(),
    deleteExpense: vi.fn(),
    createSettlement: vi.fn(),
    deleteSettlement: vi.fn(),
    getExportCsvUrl: vi.fn((id) => `/api/v1/groups/${id}/export.csv`),
    getOpenApiUrl: vi.fn(() => '/api/v1/openapi.json'),
  },
}));

const MOCK_DASHBOARD = {
  group: {
    id: 1,
    name: 'Lake Tahoe Weekend',
    description: 'Cabin & ski rentals',
    currency: 'USD',
    currencyConfig: { code: 'USD', symbol: '$', name: 'US Dollar', minorUnitDigits: 2 },
  },
  members: [
    { id: 1, name: 'Aarav', avatarColor: '#4f46e5' },
    { id: 2, name: 'Maya', avatarColor: '#0891b2' },
    { id: 3, name: 'Liam', avatarColor: '#059669' },
  ],
  expenses: [
    {
      id: 10,
      paidByMemberId: 1,
      paidByName: 'Aarav',
      amountCents: 9000,
      description: 'Cabin deposit',
      category: 'Lodging',
      splitType: 'equal',
      incurredAt: '2026-12-01T12:00:00.000Z',
      splits: [
        { memberId: 1, memberName: 'Aarav', shareCents: 3000, shareValue: 1 },
        { memberId: 2, memberName: 'Maya', shareCents: 3000, shareValue: 1 },
        { memberId: 3, memberName: 'Liam', shareCents: 3000, shareValue: 1 },
      ],
    },
  ],
  settlements: [],
  ledger: {
    memberBalances: [
      {
        memberId: 1,
        name: 'Aarav',
        avatarColor: '#4f46e5',
        totalPaidCents: 9000,
        totalShareCents: 3000,
        settlementsPaidCents: 0,
        settlementsReceivedCents: 0,
        netCents: 6000,
        expensesPaidCount: 1,
        expensesParticipatedCount: 1,
      },
      {
        memberId: 2,
        name: 'Maya',
        avatarColor: '#0891b2',
        totalPaidCents: 0,
        totalShareCents: 3000,
        settlementsPaidCents: 0,
        settlementsReceivedCents: 0,
        netCents: -3000,
        expensesPaidCount: 0,
        expensesParticipatedCount: 1,
      },
      {
        memberId: 3,
        name: 'Liam',
        avatarColor: '#059669',
        totalPaidCents: 0,
        totalShareCents: 3000,
        settlementsPaidCents: 0,
        settlementsReceivedCents: 0,
        netCents: -3000,
        expensesPaidCount: 0,
        expensesParticipatedCount: 1,
      },
    ],
    rawDebts: [
      { fromMemberId: 2, fromName: 'Maya', toMemberId: 1, toName: 'Aarav', amountCents: 3000 },
      { fromMemberId: 3, fromName: 'Liam', toMemberId: 1, toName: 'Aarav', amountCents: 3000 },
      { fromMemberId: 2, fromName: 'Maya', toMemberId: 3, toName: 'Liam', amountCents: 500 },
    ],
    simplifiedDebts: [
      { fromMemberId: 2, fromName: 'Maya', toMemberId: 1, toName: 'Aarav', amountCents: 3000 },
      { fromMemberId: 3, fromName: 'Liam', toMemberId: 1, toName: 'Aarav', amountCents: 3000 },
    ],
    metrics: {
      totalSpendCents: 9000,
      totalSettledCents: 0,
      totalUnsettledCents: 6000,
      rawTransactionCount: 3,
      simplifiedTransactionCount: 2,
      transactionsSaved: 1,
      reductionPercent: 33,
      algorithmUsed: 'exact-subset-dp',
      executionTimeMs: 0.08,
    },
  },
  categoryBreakdown: [{ category: 'Lodging', amountCents: 9000, percent: 100 }],
  activity: [
    {
      id: 1,
      action: 'EXPENSE_ADDED',
      summary: 'Aarav paid $90.00 for "Cabin deposit"',
      createdAt: '2026-12-01T12:00:00.000Z',
    },
  ],
};

describe('SplitSense App dashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getHealth.mockResolvedValue({ status: 'ok' });
    api.getMetadata.mockResolvedValue({
      currencies: [{ code: 'USD', symbol: '$', name: 'US Dollar', minorUnitDigits: 2 }],
      categories: ['Lodging', 'Food & Dining', 'Other'],
      settlementMethods: ['Cash', 'Bank Transfer'],
      presets: [],
    });
    api.listGroups.mockResolvedValue({
      groups: [{ id: 1, name: 'Lake Tahoe Weekend', currency: 'USD' }],
    });
    api.getGroupDashboard.mockResolvedValue(MOCK_DASHBOARD);
  });

  it('renders KPI simplification metrics, member balances, and interactive tab navigation', async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Lake Tahoe Weekend' })).toBeInTheDocument();
    });

    expect(screen.getByText('3 → 2')).toBeInTheDocument();
    expect(screen.getByText('33% fewer transfers')).toBeInTheDocument();

    // Toggle Raw vs Simplified transfer view
    await user.click(screen.getByRole('button', { name: /Raw \(3\)/i }));
    expect(screen.getByText(/Raw direct bilateral debts \(3 transfers\)/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Simplified \(2\)/i }));

    // Inspect member balance breakdown
    await user.click(screen.getByRole('button', { name: /Aarav \+\$60\.00/i }));
    expect(screen.getByText(/Aarav’s Ledger Breakdown/i)).toBeInTheDocument();

    // Switch to Expenses Ledger tab
    await user.click(screen.getByRole('tab', { name: /Expenses Ledger/i }));
    expect(screen.getByText('Cabin deposit')).toBeInTheDocument();

    // Switch to Settlements & Activity tab
    await user.click(screen.getByRole('tab', { name: /Settlements & Activity/i }));
    expect(screen.getByText(/Aarav paid \$90\.00/i)).toBeInTheDocument();
  });
});
