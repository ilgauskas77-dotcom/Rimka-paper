// Cloudflare Pages Function: /api/auth
// Handles email + password registration, sign-in, recovery-code password reset,
// recovery-code regeneration, session check, and sign-out using Cloudflare D1.

import {
  CloudflareEnv,
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  createDriverSession,
  ensureD1Schema,
  extractSessionToken,
  generateRandomHex,
  generateRecoveryCode,
  getAuthenticatedDriver,
  hashPassword,
  isValidMutationOrigin,
  jsonResponse,
  normalizeRecoveryCode,
  sha256Hex,
  timingSafeEqualHex,
} from '../../cloudflare/authHelpers';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_EMAIL_LEN = 120;
const MIN_PASSWORD_LEN = 8;
const MAX_PASSWORD_LEN = 128;
const MAX_AUTH_BODY_BYTES = 4096;
const MAX_FAILED_RESET_ATTEMPTS = 5;
const RESET_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ACCOUNTS = 3;

async function getAccountRegistrationStatus(db: CloudflareEnv['DB']): Promise<{
  maxAccounts: number;
  accountCount: number;
  registrationOpen: boolean;
}> {
  if (!db) {
    return {maxAccounts: MAX_ACCOUNTS, accountCount: 0, registrationOpen: true};
  }
  const row = await db.prepare('SELECT COUNT(*) AS cnt FROM driver_users').first<{cnt: number}>();
  const accountCount = Number(row?.cnt ?? 0);
  return {
    maxAccounts: MAX_ACCOUNTS,
    accountCount,
    registrationOpen: accountCount < MAX_ACCOUNTS,
  };
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  password_salt: string;
  sync_key: string;
  recovery_hash: string | null;
  recovery_salt: string | null;
  failed_reset_count: number | null;
  reset_locked_until: string | null;
  created_at: string;
}

export const onRequestGet = async (context: {request: Request; env: CloudflareEnv}) => {
  const {request, env} = context;
  if (!env.DB) {
    return jsonResponse({
      configured: false,
      authenticated: false,
      user: null,
      registrationOpen: true,
      maxAccounts: MAX_ACCOUNTS,
    });
  }

  try {
    await ensureD1Schema(env.DB);
    const regStatus = await getAccountRegistrationStatus(env.DB);
    const user = await getAuthenticatedDriver(request, env.DB);
    if (!user) {
      return jsonResponse({
        configured: true,
        authenticated: false,
        user: null,
        registrationOpen: regStatus.registrationOpen,
        maxAccounts: regStatus.maxAccounts,
      });
    }
    return jsonResponse({
      configured: true,
      authenticated: true,
      user: {email: user.email, createdAt: user.createdAt},
      registrationOpen: regStatus.registrationOpen,
      maxAccounts: regStatus.maxAccounts,
    });
  } catch {
    return jsonResponse({error: 'Unable to verify session.'}, 500);
  }
};

export const onRequestPost = async (context: {request: Request; env: CloudflareEnv}) => {
  const {request, env} = context;
  if (!env.DB) {
    return jsonResponse({error: 'Cloudflare D1 database is not connected.'}, 503);
  }

  if (!isValidMutationOrigin(request)) {
    return jsonResponse({error: 'Invalid request origin.'}, 403);
  }

  const contentLength = Number(request.headers.get('content-length') || '0');
  if (contentLength > MAX_AUTH_BODY_BYTES) {
    return jsonResponse({error: 'Request too large.'}, 413);
  }

  let body: {
    action?: string;
    email?: string;
    password?: string;
    newPassword?: string;
    recoveryCode?: string;
  };
  try {
    const raw = await request.text();
    if (raw.length > MAX_AUTH_BODY_BYTES) {
      return jsonResponse({error: 'Request too large.'}, 413);
    }
    body = JSON.parse(raw) as typeof body;
  } catch {
    return jsonResponse({error: 'Invalid JSON body.'}, 400);
  }

  const action = (body.action || '').trim();

  try {
    await ensureD1Schema(env.DB);

    if (action === 'logout') {
      const token = extractSessionToken(request);
      if (token) {
        const tokenHash = await sha256Hex(token);
        await env.DB.prepare('DELETE FROM driver_sessions WHERE token_hash = ?')
          .bind(tokenHash)
          .run();
      }
      return jsonResponse(
        {ok: true},
        200,
        {'Set-Cookie': buildClearSessionCookieHeader(request)}
      );
    }

    if (action === 'regenerate_recovery') {
      const authed = await getAuthenticatedDriver(request, env.DB);
      if (!authed) {
        return jsonResponse({error: 'Sign in required.'}, 401);
      }
      const nextCode = generateRecoveryCode();
      const recHashed = await hashPassword(normalizeRecoveryCode(nextCode));
      await env.DB.prepare(
        `UPDATE driver_users
         SET recovery_hash = ?, recovery_salt = ?, failed_reset_count = 0, reset_locked_until = NULL
         WHERE id = ?`
      )
        .bind(recHashed.hashHex, recHashed.saltHex, authed.id)
        .run();

      return jsonResponse({ok: true, recoveryCode: nextCode});
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email || email.length > MAX_EMAIL_LEN || !EMAIL_RE.test(email)) {
      return jsonResponse({error: 'Please enter a valid email address.'}, 400);
    }

    if (action === 'reset_password') {
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      const rawCode = typeof body.recoveryCode === 'string' ? body.recoveryCode : '';
      const normalizedCode = normalizeRecoveryCode(rawCode);

      if (normalizedCode.length !== 12) {
        return jsonResponse({error: 'Enter your 12-character recovery code (XXXX-XXXX-XXXX).'}, 400);
      }
      if (newPassword.length < MIN_PASSWORD_LEN || newPassword.length > MAX_PASSWORD_LEN) {
        return jsonResponse(
          {error: `New password must be ${MIN_PASSWORD_LEN}–${MAX_PASSWORD_LEN} characters.`},
          400
        );
      }

      const user = await env.DB.prepare(
        `SELECT id, email, password_hash, password_salt, sync_key, recovery_hash, recovery_salt,
                failed_reset_count, reset_locked_until, created_at
         FROM driver_users
         WHERE email = ?`
      )
        .bind(email)
        .first<UserRow>();

      if (!user || !user.recovery_hash || !user.recovery_salt) {
        return jsonResponse({error: 'Invalid email or recovery code.'}, 401);
      }

      const now = Date.now();
      if (user.reset_locked_until && Date.parse(user.reset_locked_until) > now) {
        return jsonResponse(
          {error: 'Too many failed reset attempts. Please try again in 15 minutes.'},
          429
        );
      }

      const check = await hashPassword(normalizedCode, user.recovery_salt);
      if (!timingSafeEqualHex(check.hashHex, user.recovery_hash)) {
        const nextFails = (user.failed_reset_count ?? 0) + 1;
        const lockedUntil =
          nextFails >= MAX_FAILED_RESET_ATTEMPTS
            ? new Date(now + RESET_LOCKOUT_MS).toISOString()
            : null;
        await env.DB.prepare(
          `UPDATE driver_users
           SET failed_reset_count = ?, reset_locked_until = ?
           WHERE id = ?`
        )
          .bind(lockedUntil ? 0 : nextFails, lockedUntil, user.id)
          .run();
        return jsonResponse({error: 'Invalid email or recovery code.'}, 401);
      }

      const nextPass = await hashPassword(newPassword);
      const nextRecoveryCode = generateRecoveryCode();
      const nextRecovery = await hashPassword(normalizeRecoveryCode(nextRecoveryCode));

      await env.DB.prepare(
        `UPDATE driver_users
         SET password_hash = ?, password_salt = ?,
             recovery_hash = ?, recovery_salt = ?,
             failed_reset_count = 0, reset_locked_until = NULL
         WHERE id = ?`
      )
        .bind(
          nextPass.hashHex,
          nextPass.saltHex,
          nextRecovery.hashHex,
          nextRecovery.saltHex,
          user.id
        )
        .run();

      // Invalidate all prior sessions on password reset
      await env.DB.prepare('DELETE FROM driver_sessions WHERE user_id = ?').bind(user.id).run();

      const session = await createDriverSession(env.DB, user.id);
      return jsonResponse(
        {
          ok: true,
          token: session.token,
          user: {email: user.email, createdAt: user.created_at},
          recoveryCode: nextRecoveryCode,
        },
        200,
        {'Set-Cookie': buildSessionCookieHeader(session.token, request)}
      );
    }

    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < MIN_PASSWORD_LEN || password.length > MAX_PASSWORD_LEN) {
      return jsonResponse(
        {error: `Password must be ${MIN_PASSWORD_LEN}–${MAX_PASSWORD_LEN} characters.`},
        400
      );
    }

    if (action === 'register') {
      const existing = await env.DB.prepare('SELECT id FROM driver_users WHERE email = ?')
        .bind(email)
        .first<{id: string}>();

      if (existing) {
        return jsonResponse(
          {error: 'An account with this email already exists. Please sign in.'},
          409
        );
      }

      const regStatus = await getAccountRegistrationStatus(env.DB);
      if (!regStatus.registrationOpen) {
        return jsonResponse(
          {
            error: `Account limit reached (maximum ${MAX_ACCOUNTS} accounts allowed). Please sign in.`,
            limitReached: true,
            registrationOpen: false,
          },
          403
        );
      }

      const id = `u_${generateRandomHex(16)}`;
      const syncKey = `USR-${generateRandomHex(16).toUpperCase()}`;
      const createdAt = new Date().toISOString();
      const {hashHex, saltHex} = await hashPassword(password);
      const recoveryCode = generateRecoveryCode();
      const recoveryHashed = await hashPassword(normalizeRecoveryCode(recoveryCode));

      await env.DB.prepare(
        `INSERT INTO driver_users (
           id, email, password_hash, password_salt, sync_key,
           recovery_hash, recovery_salt, failed_reset_count, reset_locked_until, created_at
         )
         SELECT ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?
         WHERE (SELECT COUNT(*) FROM driver_users) < ?`
      )
        .bind(
          id,
          email,
          hashHex,
          saltHex,
          syncKey,
          recoveryHashed.hashHex,
          recoveryHashed.saltHex,
          createdAt,
          MAX_ACCOUNTS
        )
        .run();

      const inserted = await env.DB.prepare('SELECT id FROM driver_users WHERE id = ?')
        .bind(id)
        .first<{id: string}>();
      if (!inserted) {
        return jsonResponse(
          {
            error: `Account limit reached (maximum ${MAX_ACCOUNTS} accounts allowed). Please sign in.`,
            limitReached: true,
            registrationOpen: false,
          },
          403
        );
      }

      const nextStatus = await getAccountRegistrationStatus(env.DB);
      const session = await createDriverSession(env.DB, id);
      return jsonResponse(
        {
          ok: true,
          token: session.token,
          user: {email, createdAt},
          recoveryCode,
          registrationOpen: nextStatus.registrationOpen,
          maxAccounts: nextStatus.maxAccounts,
        },
        201,
        {'Set-Cookie': buildSessionCookieHeader(session.token, request)}
      );
    }

    if (action === 'login') {
      const user = await env.DB.prepare(
        `SELECT id, email, password_hash, password_salt, sync_key, recovery_hash, recovery_salt,
                failed_reset_count, reset_locked_until, created_at
         FROM driver_users
         WHERE email = ?`
      )
        .bind(email)
        .first<UserRow>();

      if (!user) {
        return jsonResponse({error: 'Invalid email or password.'}, 401);
      }

      const {hashHex} = await hashPassword(password, user.password_salt);
      if (!timingSafeEqualHex(hashHex, user.password_hash)) {
        return jsonResponse({error: 'Invalid email or password.'}, 401);
      }

      const session = await createDriverSession(env.DB, user.id);
      return jsonResponse(
        {
          ok: true,
          token: session.token,
          user: {email: user.email, createdAt: user.created_at},
        },
        200,
        {'Set-Cookie': buildSessionCookieHeader(session.token, request)}
      );
    }

    return jsonResponse({error: 'Unsupported action.'}, 400);
  } catch {
    return jsonResponse({error: 'Authentication failed. Please try again.'}, 500);
  }
};
