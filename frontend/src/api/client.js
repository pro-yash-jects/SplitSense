const BASE_URL = (import.meta.env.VITE_BACKEND || '').replace(/\/$/, '');

function newIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const { headers: optionHeaders, ...restOptions } = options;
  const config = {
    credentials: 'include',
    ...restOptions,
    headers: {
      'Content-Type': 'application/json',
      ...(optionHeaders || {}),
    },
  };

  const res = await fetch(url, config);
  if (res.status === 204) return null;

  const contentType = res.headers.get('content-type') || '';
  const body = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const message =
      body?.error?.message ||
      body?.error ||
      (typeof body === 'string' && body) ||
      `Request failed with status ${res.status}`;
    const err = new Error(message);
    err.status = res.status;
    err.code = body?.error?.code;
    err.details = body?.error?.details;
    throw err;
  }

  return body;
}

export const api = {
  getHealth: () => request('/api/v1/health'),
  getMetadata: () => request('/api/v1/metadata'),

  // Auth
  getMe: () => request('/api/v1/auth/me'),
  register: (payload) =>
    request('/api/v1/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) =>
    request('/api/v1/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  loginDemo: (account = 'aarav') =>
    request('/api/v1/auth/demo', { method: 'POST', body: JSON.stringify({ account }) }),
  logout: () => request('/api/v1/auth/logout', { method: 'POST' }),

  // Groups
  listGroups: () => request('/api/v1/groups'),
  getGroupDashboard: (groupId) => request(`/api/v1/groups/${groupId}`),
  createGroup: (payload) =>
    request('/api/v1/groups', { method: 'POST', body: JSON.stringify(payload) }),
  joinGroup: (inviteCode) =>
    request('/api/v1/groups/join', { method: 'POST', body: JSON.stringify({ inviteCode }) }),
  rotateInviteCode: (groupId) =>
    request(`/api/v1/groups/${groupId}/invite-code`, { method: 'POST' }),
  updateGroup: (groupId, payload) =>
    request(`/api/v1/groups/${groupId}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteGroup: (groupId) => request(`/api/v1/groups/${groupId}`, { method: 'DELETE' }),

  // Members & Roles
  addMember: (groupId, payload) =>
    request(`/api/v1/groups/${groupId}/members`, { method: 'POST', body: JSON.stringify(payload) }),
  updateMemberRole: (groupId, memberId, role) =>
    request(`/api/v1/groups/${groupId}/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
  removeMember: (groupId, memberId) =>
    request(`/api/v1/groups/${groupId}/members/${memberId}`, { method: 'DELETE' }),

  // Expenses (with Idempotency-Key on POST)
  createExpense: (groupId, payload, idempotencyKey = newIdempotencyKey()) =>
    request(`/api/v1/groups/${groupId}/expenses`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(payload),
    }),
  updateExpense: (groupId, expenseId, payload) =>
    request(`/api/v1/groups/${groupId}/expenses/${expenseId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteExpense: (groupId, expenseId) =>
    request(`/api/v1/groups/${groupId}/expenses/${expenseId}`, { method: 'DELETE' }),

  // Settlements (with Idempotency-Key on POST)
  createSettlement: (groupId, payload, idempotencyKey = newIdempotencyKey()) =>
    request(`/api/v1/groups/${groupId}/settlements`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(payload),
    }),
  deleteSettlement: (groupId, settlementId) =>
    request(`/api/v1/groups/${groupId}/settlements/${settlementId}`, { method: 'DELETE' }),

  // Recurring Expenses
  createRecurring: (groupId, payload) =>
    request(`/api/v1/groups/${groupId}/recurring`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateRecurring: (groupId, recurringId, payload) =>
    request(`/api/v1/groups/${groupId}/recurring/${recurringId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteRecurring: (groupId, recurringId) =>
    request(`/api/v1/groups/${groupId}/recurring/${recurringId}`, { method: 'DELETE' }),
  triggerRecurring: (groupId, recurringId) =>
    request(`/api/v1/groups/${groupId}/recurring/${recurringId}/trigger`, { method: 'POST' }),
  processDueRecurring: (groupId) =>
    request(`/api/v1/groups/${groupId}/recurring/process-due`, { method: 'POST' }),

  getExportCsvUrl: (groupId) => `${BASE_URL}/api/v1/groups/${groupId}/export.csv`,
  getOpenApiUrl: () => `${BASE_URL}/api/v1/openapi.json`,
};
