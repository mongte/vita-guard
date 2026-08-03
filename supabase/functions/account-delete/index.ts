/**
 * POST /functions/v1/account-delete
 *
 * Authenticated user JWT required. Purges all user-owned data, then deletes
 * the auth user via Admin API (service role — server only).
 *
 * Purge order (explicit, before auth delete):
 *  1. Suppress pending push outbox (issue_notifications)
 *  2. intake_logs
 *  3. issue_notifications (remaining)
 *  4. user_stack_items
 *  5. user_devices
 *  6. pending_products rows + match-photos storage under {user_id}/
 *  7. profiles
 *  8. auth.admin.deleteUser
 *
 * Env (Supabase Edge auto-injects; never ship service role to clients):
 *  - SUPABASE_URL
 *  - SUPABASE_ANON_KEY
 *  - SUPABASE_SERVICE_ROLE_KEY
 *
 * See ./README.md for secrets & deploy notes.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.8';

import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

const MATCH_PHOTOS_BUCKET = 'match-photos';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonResponse({ error: 'missing_authorization' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error(
      JSON.stringify({
        level: 'error',
        fn: 'account-delete',
        msg: 'missing_env',
        hasUrl: Boolean(supabaseUrl),
        hasAnon: Boolean(anonKey),
        hasService: Boolean(serviceRoleKey),
      }),
    );
    return jsonResponse({ error: 'server_misconfigured' }, 500);
  }

  // Resolve caller from user JWT (never trust body for user id).
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser();

  if (userError || !user) {
    return jsonResponse(
      { error: 'invalid_token', detail: userError?.message ?? null },
      401,
    );
  }

  const userId = user.id;

  // Service role — bypasses RLS; used only on this server path.
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const steps: string[] = [];
  const warnings: string[] = [];
  const warn = (step: string, detail: unknown) => {
    console.warn(
      JSON.stringify({
        level: 'warn',
        fn: 'account-delete',
        user_id: userId,
        step,
        detail,
      }),
    );
  };

  try {
    // 1) Suppress unfinished push outbox (audit-friendly before hard delete)
    {
      const { error } = await admin
        .from('issue_notifications')
        .update({
          status: 'suppressed',
          suppress_reason: 'account_deleted',
        })
        .eq('user_id', userId)
        .in('status', ['pending', 'sending', 'failed']);
      if (error) warn('suppress_outbox', error.message);
      else steps.push('suppress_outbox');
    }

    // 2) intake_logs (Model A habit history)
    {
      const { error } = await admin
        .from('intake_logs')
        .delete()
        .eq('user_id', userId);
      if (error) throw new Error(`intake_logs: ${error.message}`);
      steps.push('intake_logs');
    }

    // 3) remaining issue_notifications
    {
      const { error } = await admin
        .from('issue_notifications')
        .delete()
        .eq('user_id', userId);
      if (error) throw new Error(`issue_notifications: ${error.message}`);
      steps.push('issue_notifications');
    }

    // 4) user_stack_items
    {
      const { error } = await admin
        .from('user_stack_items')
        .delete()
        .eq('user_id', userId);
      if (error) throw new Error(`user_stack_items: ${error.message}`);
      steps.push('user_stack_items');
    }

    // 5) user_devices (push tokens)
    {
      const { error } = await admin
        .from('user_devices')
        .delete()
        .eq('user_id', userId);
      if (error) throw new Error(`user_devices: ${error.message}`);
      steps.push('user_devices');
    }

    // 6a) pending_products — collect photo paths first (ON DELETE SET NULL on auth)
    let photoPaths: string[] = [];
    {
      const { data: pendingRows, error: listErr } = await admin
        .from('pending_products')
        .select('id, photo_path')
        .eq('user_id', userId);
      if (listErr) throw new Error(`pending_products list: ${listErr.message}`);

      photoPaths = (pendingRows ?? [])
        .map((r: { photo_path: string | null }) => r.photo_path)
        .filter((p): p is string => Boolean(p));

      const { error } = await admin
        .from('pending_products')
        .delete()
        .eq('user_id', userId);
      if (error) throw new Error(`pending_products: ${error.message}`);
      steps.push('pending_products');
    }

    // 6b) Storage: match-photos under {user_id}/ (+ explicit photo_path).
    // Bucket missing → skip with warning; list/remove failures with objects → throw.
    {
      const storageResult = await removeUserMatchPhotos(admin, userId, photoPaths);
      steps.push(storageResult.step);
      if (storageResult.warning) {
        warnings.push(storageResult.warning);
      }
    }

    // 7) profiles
    {
      const { error } = await admin
        .from('profiles')
        .delete()
        .eq('user_id', userId);
      if (error) throw new Error(`profiles: ${error.message}`);
      steps.push('profiles');
    }

    // 8) Auth user (Admin API). Cascades remaining FKs with ON DELETE CASCADE.
    {
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw new Error(`auth.deleteUser: ${error.message}`);
      steps.push('auth_user');
    }

    console.log(
      JSON.stringify({
        level: 'info',
        fn: 'account-delete',
        user_id: userId,
        status: 'ok',
        steps,
        warnings,
      }),
    );

    return jsonResponse({
      ok: true,
      purged: steps,
      ...(warnings.length > 0 ? { warnings } : {}),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(
      JSON.stringify({
        level: 'error',
        fn: 'account-delete',
        user_id: userId,
        steps_done: steps,
        error: message,
      }),
    );
    return jsonResponse(
      { error: 'purge_failed', detail: message, steps_done: steps },
      500,
    );
  }
});

const STORAGE_LIST_PAGE = 100;
/** Safety cap: max objects listed per user folder (MVP should be tiny). */
const STORAGE_LIST_MAX = 50_000;
const STORAGE_REMOVE_CHUNK = 100;

type StoragePurgeResult = {
  /** Step label recorded in `purged` (never claim clean wipe if skipped). */
  step: 'storage_match_photos' | 'storage_match_photos_skipped';
  warning?: string;
  removed: number;
};

/**
 * Remove match-photos objects for the user.
 * Path convention (design): `{user_id}/{pending_id}.jpg`
 *
 * Failure policy (O1/O2):
 * - Bucket not found → non-fatal (`storage_match_photos_skipped` + warning)
 * - List paginated until empty (or cap)
 * - Non-missing list error with no known paths → throw
 * - Any remove error when objects were targeted → throw (no silent residual)
 */
async function removeUserMatchPhotos(
  // deno-lint-ignore no-explicit-any
  admin: any,
  userId: string,
  extraPaths: string[],
): Promise<StoragePurgeResult> {
  const toRemove = new Set<string>();

  for (const p of extraPaths) {
    // photo_path may be "userId/file.jpg" or full storage path
    const normalized = p.replace(/^\/+/, '').replace(/^match-photos\//, '');
    if (normalized.startsWith(`${userId}/`)) {
      toRemove.add(normalized);
    }
  }

  let listComplete = false;
  let listErrorMessage: string | null = null;

  // Paginated list of folder {user_id}/
  try {
    let offset = 0;
    for (;;) {
      const { data: listed, error: listError } = await admin.storage
        .from(MATCH_PHOTOS_BUCKET)
        .list(userId, { limit: STORAGE_LIST_PAGE, offset });

      if (listError) {
        listErrorMessage = listError.message ?? String(listError);
        if (isBucketNotFoundError(listErrorMessage, listError)) {
          console.warn(
            JSON.stringify({
              level: 'warn',
              fn: 'account-delete',
              step: 'storage_list',
              detail: 'bucket_missing',
              message: listErrorMessage,
            }),
          );
          // Pre-PR10a: no bucket yet — nothing durable in Storage to wipe.
          return {
            step: 'storage_match_photos_skipped',
            warning: 'storage_bucket_missing',
            removed: 0,
          };
        }
        break;
      }

      const items = listed ?? [];
      for (const obj of items) {
        // Skip folder placeholders Supabase may inject
        if (obj?.name && obj.name !== '.emptyFolderPlaceholder') {
          toRemove.add(`${userId}/${obj.name}`);
        }
      }

      if (items.length < STORAGE_LIST_PAGE) {
        listComplete = true;
        break;
      }
      offset += STORAGE_LIST_PAGE;
      if (offset >= STORAGE_LIST_MAX) {
        throw new Error(
          `storage_list: pagination cap exceeded (${STORAGE_LIST_MAX}) under ${userId}/`,
        );
      }
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.startsWith('storage_list:')) throw e;
    if (isBucketNotFoundError(msg, e)) {
      return {
        step: 'storage_match_photos_skipped',
        warning: 'storage_bucket_missing',
        removed: 0,
      };
    }
    listErrorMessage = msg;
  }

  // List failed for a reason other than missing bucket.
  if (!listComplete && listErrorMessage) {
    if (toRemove.size === 0) {
      // Cannot assert empty folder and no DB photo_paths — fail closed.
      throw new Error(`storage_list: ${listErrorMessage}`);
    }
    // Proceed with known photo_paths only; incomplete folder listing.
    console.warn(
      JSON.stringify({
        level: 'warn',
        fn: 'account-delete',
        step: 'storage_list_partial',
        detail: listErrorMessage,
        known_paths: toRemove.size,
      }),
    );
  }

  if (toRemove.size === 0) {
    return { step: 'storage_match_photos', removed: 0 };
  }

  const paths = [...toRemove];
  for (let i = 0; i < paths.length; i += STORAGE_REMOVE_CHUNK) {
    const chunk = paths.slice(i, i + STORAGE_REMOVE_CHUNK);
    const { error: removeError } = await admin.storage
      .from(MATCH_PHOTOS_BUCKET)
      .remove(chunk);
    if (removeError) {
      // Hard fail: do not claim storage_match_photos purged with residuals.
      throw new Error(
        `storage_remove: ${removeError.message} (attempted ${chunk.length} of ${paths.length})`,
      );
    }
  }

  // If list was incomplete, do not claim full wipe even if known paths removed.
  if (!listComplete && listErrorMessage) {
    throw new Error(
      `storage_list_incomplete: removed ${paths.length} known path(s) but folder list failed: ${listErrorMessage}`,
    );
  }

  return { step: 'storage_match_photos', removed: paths.length };
}

function isBucketNotFoundError(message: string, err: unknown): boolean {
  const m = message.toLowerCase();
  if (
    m.includes('bucket not found') ||
    (m.includes('not found') && m.includes('bucket')) ||
    m.includes('no such bucket')
  ) {
    return true;
  }
  // Supabase StorageError may carry statusCode / status (string or number).
  if (err && typeof err === 'object') {
    // deno-lint-ignore no-explicit-any
    const e = err as any;
    const status = e.statusCode ?? e.status;
    if (
      (status === 404 || status === '404') &&
      (m.includes('bucket') || m.includes('not found') || !message)
    ) {
      return true;
    }
  }
  return false;
}
