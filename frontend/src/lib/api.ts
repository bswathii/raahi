import type { CommandResponse, DashboardState, NearbyPlace, Order, RiderStatus } from '../types';

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errBody = data as { error?: string; message?: string };
    throw new Error(errBody.message || errBody.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getState: () => apiJson<DashboardState>('/api/state'),

  getNextDeliveryRoute: (lat: number, lng: number) =>
    apiJson<{ activeOrder: Order | null; distanceKm: number | null; etaMinutes: number | null; routeSource: string }>(
      `/api/next-delivery/route?lat=${lat}&lng=${lng}`,
    ),

  setRiderStatus: (status: RiderStatus) =>
    apiJson<{ ok: boolean; rider: DashboardState['rider'] }>('/api/rider/status', {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),

  sendCommand: (payload: {
    text: string;
    sessionId: string;
    inputMethod: 'wispr_flow' | 'typed' | 'web_speech';
    location?: { lat: number; lng: number } | null;
  }) =>
    apiJson<CommandResponse>('/api/command', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  confirmAction: (id: string, payload?: { message?: string; language?: string }) =>
    apiJson<{ ok: boolean; status: string; handoffUri?: string; handoffState?: string; reply: string; pendingAction: unknown }>(
      `/api/actions/${encodeURIComponent(id)}/confirm`,
      { method: 'POST', body: JSON.stringify(payload ?? {}) },
    ),

  cancelAction: (id: string) =>
    apiJson<{ ok: boolean; status: string; reply: string }>(`/api/actions/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
    }),

  saveScannedOrder: (payload: {
    customer_name: string;
    customer_phone: string;
    phone_masked: boolean;
    drop_address: string;
    drop_area: string;
    order_code: string;
    items_summary?: string;
    payout_rupees?: number;
  }) => apiJson<{ ok: boolean; order: Order }>('/api/orders/scan', { method: 'POST', body: JSON.stringify(payload) }),

  updateOrder: (id: string, patch: Partial<Order>) =>
    apiJson<{ ok: boolean; order: Order }>(`/api/orders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  activateOrder: (id: string) =>
    apiJson<{ ok: boolean; activeOrder: Order }>(`/api/orders/${encodeURIComponent(id)}/activate`, {
      method: 'POST',
    }),

  completeOrder: (id: string) =>
    apiJson<{ ok: boolean; earnings: DashboardState['earnings']; earnedRupees: number; incentiveRupees: number; nextOrder: Order | null }>(
      `/api/orders/${encodeURIComponent(id)}/complete`,
      { method: 'POST' },
    ),

  getNearby: (lat: number, lng: number, category: string, query?: string) =>
    apiJson<{ ok: boolean; category: string; places: NearbyPlace[]; source: string; isFallback: boolean; warning?: string }>(
      `/api/nearby?lat=${lat}&lng=${lng}&category=${encodeURIComponent(category)}&query=${encodeURIComponent(query ?? category)}`,
    ),

  getWeather: (lat: number, lng: number) =>
    apiJson<{ ok: boolean; weather: { temperature_c: number; feels_like_c: number; conditions: string | null; rain_chance_next_hours_percent: number; source: string } }>(
      `/api/weather?lat=${lat}&lng=${lng}`,
    ),

  addContact: (payload: { name: string; phone: string; relation: string }) =>
    apiJson<{ ok: boolean; contacts: DashboardState['contacts'] }>('/api/safety/contacts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteContact: (id: number) =>
    apiJson<{ ok: boolean; contacts: DashboardState['contacts'] }>(`/api/safety/contacts/${id}`, {
      method: 'DELETE',
    }),

  safetyCheckin: (note?: string) =>
    apiJson<{ ok: boolean; events: DashboardState['safetyEvents'] }>('/api/safety/checkin', {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),

  safetySos: (note?: string) =>
    apiJson<{ ok: boolean; events: DashboardState['safetyEvents']; contacts: DashboardState['contacts'] }>('/api/safety/sos', {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),

  startGuardian: (riderName?: string) =>
    apiJson<{ ok: boolean; token: string; sharePath: string; shareUrl: string; expiresAt: number; ttlMinutes: number }>(
      '/api/guardian/start',
      { method: 'POST', body: JSON.stringify({ riderName }) },
    ),

  pushGuardianLocation: (token: string, coords: { lat: number; lng: number; accuracyM?: number }) =>
    apiJson<{ ok: boolean; status: unknown }>(`/api/guardian/${encodeURIComponent(token)}/location`, {
      method: 'POST',
      body: JSON.stringify(coords),
    }),

  stopGuardian: (token: string, riderOk = true) =>
    apiJson<{ ok: boolean; status: unknown }>(`/api/guardian/${encodeURIComponent(token)}/stop`, {
      method: 'POST',
      body: JSON.stringify({ riderOk }),
    }),

  getVoiceStatus: () =>
    apiJson<{ configured: boolean; rtcTokensReady: boolean; agentReady: boolean; missing: string[] }>('/api/voice/status'),

  startVoiceSession: () =>
    apiJson<{
      appId: string;
      channel: string;
      token: string;
      uid: number;
      agentUid: number;
      agentId: string;
      agentStatus?: string;
    }>('/api/voice/start', { method: 'POST', body: JSON.stringify({}) }),

  stopVoiceSession: (agentId: string) =>
    apiJson<{ ok: boolean }>('/api/voice/stop', {
      method: 'POST',
      body: JSON.stringify({ agentId }),
    }),
};
