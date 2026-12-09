import { describe, expect, it, vi, afterEach } from 'vitest';
import { api } from '../api/client.js';

describe('API client headers & idempotency', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('preserves Content-Type: application/json when Idempotency-Key is passed on createExpense and createSettlement', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      headers: { get: () => 'application/json' },
      json: async () => ({ expense: { id: 1 } }),
    });
    globalThis.fetch = fetchMock;

    await api.createExpense(11, { paidByMemberId: 1, amount: 46, description: 'cake' }, 'test-key-1');
    const [, expInit] = fetchMock.mock.calls[0];
    expect(expInit.headers['Content-Type']).toBe('application/json');
    expect(expInit.headers['Idempotency-Key']).toBe('test-key-1');

    await api.createSettlement(11, { fromMemberId: 1, toMemberId: 2, amount: 23 }, 'test-key-2');
    const [, stlInit] = fetchMock.mock.calls[1];
    expect(stlInit.headers['Content-Type']).toBe('application/json');
    expect(stlInit.headers['Idempotency-Key']).toBe('test-key-2');
  });
});
