import {DriverProfile, ShiftTemplate, WeeklyTimesheet} from '../types/timesheet';

const SYNC_KEY_STORAGE = 'rs_timesheet_cf_sync_key_v1';
const LAST_SYNC_STORAGE = 'rs_timesheet_cf_last_sync_v1';
const SYNC_KEY_RE = /^[A-Za-z0-9_-]{6,64}$/;

export type CloudSyncStatus = 'unconfigured' | 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export const MAX_CLOUD_ACCOUNTS = 3;

export interface CloudUser {
  email: string;
  createdAt?: string;
}

// Held strictly in JS memory (never written to localStorage/sessionStorage).
// Long-lived persistence across page reloads uses the server-issued HttpOnly cookie.
let inMemoryAuthToken: string | null = null;

function buildApiHeaders(includeJson = false): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'RS-Timesheet',
  };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemoryAuthToken) {
    headers['Authorization'] = `Bearer ${inMemoryAuthToken}`;
  }
  return headers;
}

export function getOrCreateSyncKey(): string {
  try {
    const existing = localStorage.getItem(SYNC_KEY_STORAGE);
    if (existing && SYNC_KEY_RE.test(existing) && !existing.toUpperCase().startsWith('USR-')) {
      return existing;
    }
    const bytes = new Uint8Array(9);
    crypto.getRandomValues(bytes);
    const code = Array.from(bytes, (b) => b.toString(36).padStart(2, '0'))
      .join('')
      .slice(0, 12)
      .toUpperCase();
    const key = `RS-${code}`;
    localStorage.setItem(SYNC_KEY_STORAGE, key);
    return key;
  } catch {
    return 'RS-LOCAL001';
  }
}

export function setCustomSyncKey(next: string): string | null {
  const cleaned = next.trim();
  if (!SYNC_KEY_RE.test(cleaned) || cleaned.toUpperCase().startsWith('USR-')) return null;
  try {
    localStorage.setItem(SYNC_KEY_STORAGE, cleaned);
  } catch {
    // Ignore storage quota errors
  }
  return cleaned;
}

export function getLastSyncTimestamp(): string | null {
  try {
    return localStorage.getItem(LAST_SYNC_STORAGE);
  } catch {
    return null;
  }
}

function saveLastSyncTimestamp(iso: string): void {
  try {
    localStorage.setItem(LAST_SYNC_STORAGE, iso);
  } catch {
    // Ignore
  }
}

export async function checkCloudflareDbHealth(): Promise<boolean> {
  try {
    const res = await fetch('/api/sync?health=1', {
      cache: 'no-store',
      credentials: 'include',
    });
    if (!res.ok) return false;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return false;
    const data = (await res.json()) as {ok?: boolean; configured?: boolean};
    return Boolean(data.ok && data.configured);
  } catch {
    return false;
  }
}

export async function getCloudSession(): Promise<{
  configured: boolean;
  user: CloudUser | null;
  registrationOpen: boolean;
  maxAccounts: number;
}> {
  try {
    const res = await fetch('/api/auth', {
      method: 'GET',
      cache: 'no-store',
      credentials: 'include',
      headers: buildApiHeaders(false),
    });
    if (!res.ok) {
      return {
        configured: false,
        user: null,
        registrationOpen: true,
        maxAccounts: MAX_CLOUD_ACCOUNTS,
      };
    }
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return {
        configured: false,
        user: null,
        registrationOpen: true,
        maxAccounts: MAX_CLOUD_ACCOUNTS,
      };
    }
    const data = (await res.json()) as {
      configured?: boolean;
      authenticated?: boolean;
      user?: CloudUser | null;
      registrationOpen?: boolean;
      maxAccounts?: number;
    };
    return {
      configured: Boolean(data.configured),
      user: data.authenticated && data.user?.email ? data.user : null,
      registrationOpen: data.registrationOpen !== false,
      maxAccounts: typeof data.maxAccounts === 'number' ? data.maxAccounts : MAX_CLOUD_ACCOUNTS,
    };
  } catch {
    return {
      configured: false,
      user: null,
      registrationOpen: true,
      maxAccounts: MAX_CLOUD_ACCOUNTS,
    };
  }
}

async function submitAuth(
  action: 'register' | 'login',
  email: string,
  password: string
): Promise<
  | {ok: true; user: CloudUser; recoveryCode?: string; registrationOpen?: boolean}
  | {ok: false; error: string; limitReached?: boolean}
> {
  try {
    const res = await fetch('/api/auth', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: buildApiHeaders(true),
      body: JSON.stringify({action, email, password}),
    });
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return {
        ok: false,
        error: 'Cloudflare database API is only active on your deployed Cloudflare Pages site.',
      };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      token?: string;
      user?: CloudUser;
      recoveryCode?: string;
      registrationOpen?: boolean;
      limitReached?: boolean;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.user?.email) {
      return {
        ok: false,
        error: data.error || 'Authentication failed. Please try again.',
        limitReached: Boolean(data.limitReached),
      };
    }
    if (typeof data.token === 'string' && data.token.length >= 20) {
      inMemoryAuthToken = data.token;
    }
    return {
      ok: true,
      user: data.user,
      recoveryCode: data.recoveryCode,
      registrationOpen: data.registrationOpen,
    };
  } catch {
    return {ok: false, error: 'Network error. Please check your connection and try again.'};
  }
}

export function registerCloudAccount(email: string, password: string) {
  return submitAuth('register', email, password);
}

export function loginCloudAccount(email: string, password: string) {
  return submitAuth('login', email, password);
}

export async function resetCloudPassword(
  email: string,
  recoveryCode: string,
  newPassword: string
): Promise<
  {ok: true; user: CloudUser; recoveryCode?: string} | {ok: false; error: string}
> {
  try {
    const res = await fetch('/api/auth', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: buildApiHeaders(true),
      body: JSON.stringify({action: 'reset_password', email, recoveryCode, newPassword}),
    });
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return {
        ok: false,
        error: 'Cloudflare database API is only active on your deployed Cloudflare Pages site.',
      };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      token?: string;
      user?: CloudUser;
      recoveryCode?: string;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.user?.email) {
      return {ok: false, error: data.error || 'Password reset failed. Please check your code.'};
    }
    if (typeof data.token === 'string' && data.token.length >= 20) {
      inMemoryAuthToken = data.token;
    }
    return {ok: true, user: data.user, recoveryCode: data.recoveryCode};
  } catch {
    return {ok: false, error: 'Network error. Please check your connection and try again.'};
  }
}

export async function regenerateCloudRecoveryCode(): Promise<
  {ok: true; recoveryCode: string} | {ok: false; error: string}
> {
  try {
    const res = await fetch('/api/auth', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: buildApiHeaders(true),
      body: JSON.stringify({action: 'regenerate_recovery'}),
    });
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return {ok: false, error: 'Cloudflare database API is not reachable.'};
    }
    const data = (await res.json()) as {ok?: boolean; recoveryCode?: string; error?: string};
    if (!res.ok || !data.ok || !data.recoveryCode) {
      return {ok: false, error: data.error || 'Unable to generate recovery code.'};
    }
    return {ok: true, recoveryCode: data.recoveryCode};
  } catch {
    return {ok: false, error: 'Network error. Please try again.'};
  }
}

export async function logoutCloudAccount(): Promise<void> {
  try {
    await fetch('/api/auth', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: buildApiHeaders(true),
      body: JSON.stringify({action: 'logout'}),
    });
  } catch {
    // Ignore offline errors during sign out
  } finally {
    inMemoryAuthToken = null;
  }
}

export async function pullFromCloudflareDb(
  _syncKey: string,
  authenticated = false
): Promise<{
  found: boolean;
  updatedAt: string | null;
  profile?: DriverProfile;
  timesheets?: WeeklyTimesheet[];
  templates?: ShiftTemplate[];
} | null> {
  if (!authenticated) return null;
  const res = await fetch('/api/sync', {
    cache: 'no-store',
    credentials: 'include',
    headers: buildApiHeaders(false),
  });
  if (res.status === 401 || res.status === 503 || res.status === 404) return null;
  if (!res.ok) throw new Error('Cloud sync read failed');
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) return null;
  const data = (await res.json()) as {
    found: boolean;
    updatedAt: string | null;
    profile?: DriverProfile;
    timesheets?: WeeklyTimesheet[];
    templates?: ShiftTemplate[];
  };
  if (data.updatedAt) saveLastSyncTimestamp(data.updatedAt);
  return data;
}

export async function pushToCloudflareDb(
  _syncKey: string,
  payload: {
    profile: DriverProfile;
    timesheets: WeeklyTimesheet[];
    templates: ShiftTemplate[];
  },
  authenticated = false
): Promise<string | null> {
  if (!authenticated) return null;
  const res = await fetch('/api/sync', {
    method: 'POST',
    credentials: 'include',
    headers: buildApiHeaders(true),
    body: JSON.stringify(payload),
  });
  if (res.status === 401 || res.status === 503 || res.status === 404) return null;
  if (!res.ok) throw new Error('Cloud sync save failed');
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) return null;
  const data = (await res.json()) as {ok?: boolean; updatedAt?: string};
  if (data.updatedAt) {
    saveLastSyncTimestamp(data.updatedAt);
    return data.updatedAt;
  }
  return null;
}
