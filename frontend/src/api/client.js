const BASE_URL = (import.meta.env.VITE_BACKEND || '').replace(/\/$/, '');

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const config = {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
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
  listGroups: () => request('/api/v1/groups'),
  getGroupDashboard: (groupId) => request(`/api/v1/groups/${groupId}`),
  createGroup: (payload) =>
    request('/api/v1/groups', { method: 'POST', body: JSON.stringify(payload) }),
  updateGroup: (groupId, payload) =>
    request(`/api/v1/groups/${groupId}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteGroup: (groupId) => request(`/api/v1/groups/${groupId}`, { method: 'DELETE' }),
  addMember: (groupId, payload) =>
    request(`/api/v1/groups/${groupId}/members`, { method: 'POST', body: JSON.stringify(payload) }),
  removeMember: (groupId, memberId) =>
    request(`/api/v1/groups/${groupId}/members/${memberId}`, { method: 'DELETE' }),
  createExpense: (groupId, payload) =>
    request(`/api/v1/groups/${groupId}/expenses`, { method: 'POST', body: JSON.stringify(payload) }),
  updateExpense: (groupId, expenseId, payload) =>
    request(`/api/v1/groups/${groupId}/expenses/${expenseId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteExpense: (groupId, expenseId) =>
    request(`/api/v1/groups/${groupId}/expenses/${expenseId}`, { method: 'DELETE' }),
  createSettlement: (groupId, payload) =>
    request(`/api/v1/groups/${groupId}/settlements`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteSettlement: (groupId, settlementId) =>
    request(`/api/v1/groups/${groupId}/settlements/${settlementId}`, { method: 'DELETE' }),
  getExportCsvUrl: (groupId) => `${BASE_URL}/api/v1/groups/${groupId}/export.csv`,
  getOpenApiUrl: () => `${BASE_URL}/api/v1/openapi.json`,
};
