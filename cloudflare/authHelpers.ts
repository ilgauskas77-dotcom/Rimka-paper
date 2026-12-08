// Shared Web Crypto & Cloudflare D1 auth helpers for Pages Functions.
// Stored outside /functions so Cloudflare does not expose it as an HTTP route.

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{success: boolean}>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface CloudflareEnv {
  DB?: D1Database;
}

export interface AuthenticatedDriver {
  id: string;
  email: string;
  syncKey: string;
  createdAt: string;
}

const SESSION_COOKIE_NAME = 'rs_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const PBKDF2_ITERATIONS = 100_000;

let schemaReady = false;

export async function ensureD1Schema(db: D1Database): Promise<void> {
  if (schemaReady) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS driver_sync_state (
        sync_key TEXT PRIMARY KEY,
        profile_json TEXT NOT NULL DEFAULT '{}',
        timesheets_json TEXT NOT NULL DEFAULT '[]',
        templates_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      )`
    )
    .run();

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS driver_users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        sync_key TEXT NOT NULL UNIQUE,
        recovery_hash TEXT,
        recovery_salt TEXT,
        failed_reset_count INTEGER NOT NULL DEFAULT 0,
        reset_locked_until TEXT,
        created_at TEXT NOT NULL
      )`
    )
    .run();

  // Safely migrate existing driver_users tables created before password recovery was added
  const migrations = [
    'ALTER TABLE driver_users ADD COLUMN recovery_hash TEXT',
    'ALTER TABLE driver_users ADD COLUMN recovery_salt TEXT',
    'ALTER TABLE driver_users ADD COLUMN failed_reset_count INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE driver_users ADD COLUMN reset_locked_until TEXT',
  ];
  for (const sql of migrations) {
    try {
      await db.prepare(sql).run();
    } catch {
      // Column already exists
    }
  }

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS driver_sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES driver_users (id) ON DELETE CASCADE
      )`
    )
    .run();

  schemaReady = true;
}

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(extraHeaders ?? {}),
    },
  });
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function generateRandomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

// 12 unambiguous uppercase alphanumeric chars formatted as XXXX-XXXX-XXXX (~60 bits entropy)
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRecoveryCode(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let raw = '';
  for (let i = 0; i < 12; i++) {
    raw += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function normalizeRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

export async function hashPassword(password: string, saltHex?: string): Promise<{
  hashHex: string;
  saltHex: string;
}> {
  const saltBytes = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const usedSaltHex = bytesToHex(saltBytes);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return {
    hashHex: bytesToHex(new Uint8Array(derived)),
    saltHex: usedSaltHex,
  };
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const bufA = hexToBytes(a);
  const bufB = hexToBytes(b);
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  let diff = 0;
  for (let i = 0; i < bufA.length; i++) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}

export function extractSessionToken(request: Request): string | null {
  const authHeader = request.headers.get('authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length >= 20 && token.length <= 128) return token;
  }

  const cookieHeader = request.headers.get('cookie') || '';
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    if (name === SESSION_COOKIE_NAME) {
      const value = part.slice(eq + 1).trim();
      if (value.length >= 20 && value.length <= 128) return value;
    }
  }
  return null;
}

export function buildSessionCookieHeader(token: string, request: Request): string {
  const isHttps = new URL(request.url).protocol === 'https:';
  const attrs = [
    `${SESSION_COOKIE_NAME}=${token}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
  ];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  return attrs.join('; ');
}

export function buildClearSessionCookieHeader(request: Request): string {
  const isHttps = new URL(request.url).protocol === 'https:';
  const attrs = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  return attrs.join('; ');
}

export function isValidMutationOrigin(request: Request): boolean {
  // Requests with explicit Bearer token are immune to passive cookie CSRF.
  const authHeader = request.headers.get('authorization') || '';
  if (authHeader.startsWith('Bearer ') && authHeader.length > 27) {
    return true;
  }

  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      return originHost === host.toLowerCase();
    } catch {
      return false;
    }
  }

  return request.headers.get('x-requested-with') === 'RS-Timesheet';
}

export async function createDriverSession(
  db: D1Database,
  userId: string
): Promise<{token: string; expiresAt: string}> {
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000).toISOString();

  await db
    .prepare(
      `DELETE FROM driver_sessions WHERE user_id = ? AND expires_at <= ?`
    )
    .bind(userId, now.toISOString())
    .run();

  await db
    .prepare(
      `INSERT INTO driver_sessions (token_hash, user_id, expires_at, created_at)
       VALUES (?, ?, ?, ?)`
    )
    .bind(tokenHash, userId, expiresAt, now.toISOString())
    .run();

  return {token, expiresAt};
}

export async function getAuthenticatedDriver(
  request: Request,
  db: D1Database
): Promise<AuthenticatedDriver | null> {
  const token = extractSessionToken(request);
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();

  const row = await db
    .prepare(
      `SELECT u.id, u.email, u.sync_key, u.created_at
       FROM driver_sessions s
       INNER JOIN driver_users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .bind(tokenHash, nowIso)
    .first<{id: string; email: string; sync_key: string; created_at: string}>();

  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    syncKey: row.sync_key,
    createdAt: row.created_at,
  };
}
