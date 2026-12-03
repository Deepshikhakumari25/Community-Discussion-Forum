const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const ACCESS_TOKEN_KEY = 'gather_access_token';
let refreshTask: Promise<string | null> | null = null;

export interface SessionUser {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: 'ADMIN' | 'MOD' | 'MEMBER';
}

export interface PostItem {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  author: Pick<SessionUser, 'id' | 'username' | 'displayName'>;
  category: { id: string; name: string; slug: string } | null;
  tags: { tag: { name: string; slug: string } }[];
  _count: { comments: number; votes: number; bookmarks: number };
}

export interface AuthResponse {
  user: SessionUser;
  accessToken: string;
  refreshToken: string;
}

export function getAccessToken() {
  if (typeof window === 'undefined') return null;
  return window.sessionStorage.getItem(ACCESS_TOKEN_KEY);
}

export function setSession(response: AuthResponse) {
  window.sessionStorage.setItem(ACCESS_TOKEN_KEY, response.accessToken);
  window.sessionStorage.setItem('gather_refresh_token', response.refreshToken);
  window.sessionStorage.setItem('gather_user', JSON.stringify(response.user));
  window.dispatchEvent(new Event('gather:session-changed'));
}

export function clearSession() {
  window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  window.sessionStorage.removeItem('gather_refresh_token');
  window.sessionStorage.removeItem('gather_user');
  window.dispatchEvent(new Event('gather:session-changed'));
}

export function getSessionUser(): SessionUser | null {
  if (typeof window === 'undefined') return null;
  const saved = window.sessionStorage.getItem('gather_user');
  if (!saved) return null;
  try { return JSON.parse(saved) as SessionUser; } catch { clearSession(); return null; }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const send = async (token: string | null) => {
    const headers = new Headers(init.headers);
    if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
    if (token) headers.set('authorization', `Bearer ${token}`);
    return fetch(`${API_URL}/api${path}`, { ...init, headers, cache: 'no-store' });
  };
  let response = await send(getAccessToken());
  if (response.status === 401 && !path.startsWith('/auth/')) {
    refreshTask ??= refreshAccessToken().finally(() => { refreshTask = null; });
    const renewedToken = await refreshTask;
    if (renewedToken) response = await send(renewedToken);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof body?.message === 'string' ? body.message : 'Request failed. Please try again.';
    throw new Error(message);
  }
  return body as T;
}

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = window.sessionStorage.getItem('gather_refresh_token');
  const userValue = getSessionUser();
  if (!refreshToken || !userValue) {
    clearSession();
    return null;
  }
  try {
    const response = await fetch(`${API_URL}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('Session expired. Please log in again.');
    const session = await response.json() as AuthResponse;
    setSession(session);
    return session.accessToken;
  } catch {
    clearSession();
    return null;
  }
}
