const API_BASE = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/api`
  : '/api';

const ACCESS_KEY = 'queueless_access_token';
const REFRESH_KEY = 'queueless_refresh_token';

export function getStoredTokens() {
  return {
    accessToken: localStorage.getItem(ACCESS_KEY),
    refreshToken: localStorage.getItem(REFRESH_KEY)
  };
}

export function setStoredTokens(accessToken: string, refreshToken?: string) {
  localStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) {
    localStorage.setItem(REFRESH_KEY, refreshToken);
  }
}

export function clearStoredTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

async function refreshAccessToken(): Promise<string | null> {
  const { refreshToken } = getStoredTokens();
  if (!refreshToken) return null;

  const resp = await fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ refreshToken })
  });

  if (!resp.ok) {
    clearStoredTokens();
    return null;
  }

  const json = await resp.json();
  if (json?.data?.accessToken) {
    setStoredTokens(json.data.accessToken, json.data.refreshToken);
    return json.data.accessToken;
  }
  return null;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true
): Promise<T> {
  const { accessToken } = getStoredTokens();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {})
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include'
  });

  if (response.status === 401 && retryOn401) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      return apiRequest<T>(path, options, false);
    }
  }

  const json = await response.json().catch(() => ({}));
  if (!response.ok || json.success === false) {
    const message = json?.error?.message || `Request failed with status ${response.status}`;
    throw new Error(message);
  }

  return json.data as T;
}

export const api = {
  health: () =>
    apiRequest<{
      status: string;
      demoMode: boolean;
      llmProvider: string;
      llmConfigured: boolean;
      timezone: string;
    }>('/health'),

  register: (payload: { name: string; email: string; password: string; preferredLocation?: string }) =>
    apiRequest<{ user: any; accessToken: string; refreshToken: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  login: (payload: { email: string; password: string }) =>
    apiRequest<{ user: any; accessToken: string; refreshToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  logout: (refreshToken?: string | null) =>
    apiRequest('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken })
    }),

  me: () => apiRequest<any>('/auth/me'),

  // Agent
  chat: (payload: {
    conversationId?: string;
    message: string;
    location?: { label?: string; latitude?: number; longitude?: number };
  }) =>
    apiRequest<any>('/agent/chat', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  listConversations: () => apiRequest<any[]>('/agent/conversations'),
  getConversation: (id: string) => apiRequest<any>(`/agent/conversations/${id}`),
  listAgentRuns: () => apiRequest<any[]>('/agent/runs'),
  getAgentRun: (id: string) => apiRequest<any>(`/agent/runs/${id}`),

  createApproval: (payload: {
    conversationId?: string;
    providerId: string;
    serviceId: string;
    slotId: string;
    appointmentId?: string;
    actionType?: 'BOOK_APPOINTMENT' | 'RESCHEDULE_APPOINTMENT';
  }) =>
    apiRequest<any>('/agent/approvals', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  approveRequest: (id: string) =>
    apiRequest<any>(`/agent/approvals/${id}/approve`, { method: 'POST' }),

  rejectRequest: (id: string) =>
    apiRequest<any>(`/agent/approvals/${id}/reject`, { method: 'POST' }),

  // Providers
  listProviders: (params?: { q?: string; category?: string; location?: string }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.category) sp.set('category', params.category);
    if (params?.location) sp.set('location', params.location);
    const qs = sp.toString();
    return apiRequest<any[]>(`/providers${qs ? `?${qs}` : ''}`);
  },

  // Appointments
  listAppointments: (status?: string) =>
    apiRequest<any[]>(`/appointments${status ? `?status=${status}` : ''}`),
  getAppointment: (id: string) => apiRequest<any>(`/appointments/${id}`),
  cancelAppointment: (id: string, reason?: string) =>
    apiRequest<any>(`/appointments/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    }),
  getAlternatives: (id: string) => apiRequest<any>(`/appointments/${id}/alternatives`),
  rescheduleAppointment: (id: string, payload: { newSlotId: string; reason?: string }) =>
    apiRequest<any>(`/appointments/${id}/reschedule`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  // Queue
  getQueue: (appointmentId: string) => apiRequest<any>(`/queue/${appointmentId}`),
  getQueueHistory: (appointmentId: string) => apiRequest<any[]>(`/queue/${appointmentId}/history`),

  // Notifications
  listNotifications: () => apiRequest<any[]>('/notifications'),
  markNotificationRead: (id: string) =>
    apiRequest<any>(`/notifications/${id}/read`, { method: 'PATCH' }),

  // Preferences
  getPreferences: () => apiRequest<any>('/preferences'),
  updatePreferences: (payload: any) =>
    apiRequest<any>('/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),

  // Admin
  listAdminProviders: () => apiRequest<any[]>('/admin/providers'),
  createProvider: (payload: any) =>
    apiRequest<any>('/admin/providers', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  createSlot: (payload: any) =>
    apiRequest<any>('/admin/slots', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateQueue: (queueId: string, payload: any) =>
    apiRequest<any>(`/admin/queues/${queueId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),
  serveNext: (queueId: string) =>
    apiRequest<any>(`/admin/queues/${queueId}/serve-next`, { method: 'POST' }),
  completeService: (queueId: string) =>
    apiRequest<any>(`/admin/queues/${queueId}/complete-service`, { method: 'POST' }),
  simulateDelay: (queueId: string, payload: { delayMinutes: number; reason: string }) =>
    apiRequest<any>(`/admin/queues/${queueId}/simulate-delay`, {
      method: 'POST',
      body: JSON.stringify(payload)
    })
};
