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

    // 6b) Storage: match-photos under {user_id}/ (+ any explicit photo_path)
    await removeUserMatchPhotos(admin, userId, photoPaths);
    steps.push('storage_match_photos');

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
      }),
    );

    return jsonResponse({ ok: true, purged: steps });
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

/**
 * Remove match-photos objects for the user.
 * Path convention (design): `{user_id}/{pending_id}.jpg`
 * Also removes any absolute-ish paths recorded on pending rows.
 */
async function removeUserMatchPhotos(
  // deno-lint-ignore no-explicit-any
  admin: any,
  userId: string,
  extraPaths: string[],
): Promise<void> {
  const toRemove = new Set<string>();

  for (const p of extraPaths) {
    // photo_path may be "userId/file.jpg" or full storage path
    const normalized = p.replace(/^\/+/, '').replace(/^match-photos\//, '');
    if (normalized.startsWith(`${userId}/`)) {
      toRemove.add(normalized);
    }
  }

  // List folder {user_id}/
  try {
    const { data: listed, error: listError } = await admin.storage
      .from(MATCH_PHOTOS_BUCKET)
      .list(userId, { limit: 1000 });
    if (listError) {
      // Bucket may not exist yet (PR10a); non-fatal for account delete
      console.warn(
        JSON.stringify({
          level: 'warn',
          fn: 'account-delete',
          step: 'storage_list',
          detail: listError.message,
        }),
      );
    } else {
      for (const obj of listed ?? []) {
        if (obj?.name) {
          toRemove.add(`${userId}/${obj.name}`);
        }
      }
    }
  } catch (e) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        fn: 'account-delete',
        step: 'storage_list_throw',
        detail: e instanceof Error ? e.message : String(e),
      }),
    );
  }

  if (toRemove.size === 0) return;

  const paths = [...toRemove];
  const { error: removeError } = await admin.storage
    .from(MATCH_PHOTOS_BUCKET)
    .remove(paths);
  if (removeError) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        fn: 'account-delete',
        step: 'storage_remove',
        detail: removeError.message,
        count: paths.length,
      }),
    );
  }
}
