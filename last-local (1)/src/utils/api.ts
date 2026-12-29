import type {
  LeaderboardEntry,
  MatchHighlight,
  MatchResults,
  PlayerIdentity,
  PublicRoomState,
  PublicRoomSummary,
  RoomSettings,
} from '../../shared/gameTypes';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

const API_BASE = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');

export function getWebSocketUrl(): string {
  const explicit = (import.meta.env.VITE_WS_URL ?? '').trim();
  if (explicit) return explicit;
  if (API_BASE) {
    return `${API_BASE.replace(/^http/i, 'ws')}/ws`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'last-local',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }
  const fullUrl = `${API_BASE}${url}`;
  const res = await fetch(fullUrl, {
    ...options,
    headers,
    credentials: API_BASE ? 'include' : 'same-origin',
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getMe: () => request<{ identity: PlayerIdentity | null; history?: MatchResults[] }>('/api/identity/me'),

  createOrUpdateGuest: (payload: { nickname: string; avatarId: string; outfitId: string }) =>
    request<{ identity: PlayerIdentity; token?: string }>('/api/identity/guest', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  register: (payload: { username: string; password: string; nickname: string; avatarId: string; outfitId: string }) =>
    request<{ identity: PlayerIdentity; token?: string }>('/api/identity/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { username: string; password: string }) =>
    request<{ identity: PlayerIdentity; token?: string }>('/api/identity/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => request<{ ok: boolean }>('/api/identity/logout', { method: 'POST' }),

  listRooms: () => request<{ rooms: PublicRoomSummary[] }>('/api/rooms'),

  lookupRoom: (code: string) => request<{ room: PublicRoomSummary }>(`/api/rooms/${encodeURIComponent(code.trim().toUpperCase())}`),

  createRoom: (payload: { name: string; isPrivate: boolean; settings: Partial<RoomSettings> }) =>
    request<{ room: PublicRoomState }>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getLeaderboard: () => request<{ leaderboard: LeaderboardEntry[] }>('/api/leaderboard'),

  getHighlights: () => request<{ highlights: MatchHighlight[] }>('/api/highlights'),
};
