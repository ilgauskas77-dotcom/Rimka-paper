// Cloudflare Pages Function: /api/sync
// Binds to a Cloudflare D1 database named `DB` (see wrangler.toml & cloudflare/d1-schema.sql).
// Strictly requires a verified driver account session — unauthenticated visitors stay in local Demo/Test mode.

import {
  CloudflareEnv,
  ensureD1Schema,
  getAuthenticatedDriver,
  isValidMutationOrigin,
  jsonResponse,
} from '../../cloudflare/authHelpers';

interface SyncRow {
  sync_key: string;
  profile_json: string;
  timesheets_json: string;
  templates_json: string;
  updated_at: string;
}

const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB per driver snapshot

export const onRequestGet = async (context: {request: Request; env: CloudflareEnv}) => {
  const {request, env} = context;
  const url = new URL(request.url);

  if (url.searchParams.get('health') === '1') {
    return jsonResponse({ok: true, configured: Boolean(env.DB)});
  }

  if (!env.DB) {
    return jsonResponse({error: 'D1 database binding (DB) is not configured yet.'}, 503);
  }

  try {
    await ensureD1Schema(env.DB);
    const authedUser = await getAuthenticatedDriver(request, env.DB);
    if (!authedUser) {
      return jsonResponse(
        {error: 'Sign in required. Demo mode stores data locally without writing to D1.'},
        401
      );
    }

    const row = await env.DB.prepare(
      'SELECT sync_key, profile_json, timesheets_json, templates_json, updated_at FROM driver_sync_state WHERE sync_key = ?'
    )
      .bind(authedUser.syncKey)
      .first<SyncRow>();

    if (!row) {
      return jsonResponse({found: false, updatedAt: null});
    }

    return jsonResponse({
      found: true,
      updatedAt: row.updated_at,
      profile: JSON.parse(row.profile_json),
      timesheets: JSON.parse(row.timesheets_json),
      templates: JSON.parse(row.templates_json),
    });
  } catch {
    return jsonResponse({error: 'Failed to read from Cloudflare D1.'}, 500);
  }
};

export const onRequestPost = async (context: {request: Request; env: CloudflareEnv}) => {
  const {request, env} = context;

  if (!env.DB) {
    return jsonResponse({error: 'D1 database binding (DB) is not configured yet.'}, 503);
  }

  if (!isValidMutationOrigin(request)) {
    return jsonResponse({error: 'Invalid request origin.'}, 403);
  }

  const contentLength = Number(request.headers.get('content-length') || '0');
  if (contentLength > MAX_BODY_BYTES) {
    return jsonResponse({error: 'Payload too large.'}, 413);
  }

  try {
    await ensureD1Schema(env.DB);
    const authedUser = await getAuthenticatedDriver(request, env.DB);
    if (!authedUser) {
      return jsonResponse(
        {error: 'Sign in required. Demo mode does not write to Cloudflare D1.'},
        401
      );
    }

    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      return jsonResponse({error: 'Payload too large.'}, 413);
    }

    const body = JSON.parse(raw) as {
      profile?: unknown;
      timesheets?: unknown[];
      templates?: unknown[];
    };

    if (!Array.isArray(body.timesheets) || !Array.isArray(body.templates)) {
      return jsonResponse({error: 'Invalid sync payload.'}, 400);
    }

    const updatedAt = new Date().toISOString();
    const keepTemplates = body.templates.length === 0;
    await env.DB.prepare(
      keepTemplates
        ? `INSERT INTO driver_sync_state (sync_key, profile_json, timesheets_json, templates_json, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(sync_key) DO UPDATE SET
             profile_json = excluded.profile_json,
             timesheets_json = excluded.timesheets_json,
             updated_at = excluded.updated_at`
        : `INSERT INTO driver_sync_state (sync_key, profile_json, timesheets_json, templates_json, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(sync_key) DO UPDATE SET
             profile_json = excluded.profile_json,
             timesheets_json = excluded.timesheets_json,
             templates_json = excluded.templates_json,
             updated_at = excluded.updated_at`
    )
      .bind(
        authedUser.syncKey,
        JSON.stringify(body.profile ?? {}),
        JSON.stringify(body.timesheets),
        JSON.stringify(body.templates),
        updatedAt
      )
      .run();

    return jsonResponse({ok: true, updatedAt});
  } catch {
    return jsonResponse({error: 'Failed to write to Cloudflare D1.'}, 500);
  }
};
