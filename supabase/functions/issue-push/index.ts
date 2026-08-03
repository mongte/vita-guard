/**
 * issue-push — drain Confirmed Trust outbox via Expo Push (PR9).
 *
 * Design:
 * - Auth: x-cron-secret == CRON_SECRET → 401 otherwise
 * - Expire 7d stale → claim with SKIP LOCKED (sending lease)
 * - Suppress: watch off / stack inactive / issue not active / ff off
 * - Expo batches ≤100; mark sent / failed+backoff / suppressed
 * - DeviceNotRegistered → suppress + deactivate user_devices
 *
 * Response: { "sent": N, "failed": N, "suppressed": N, "deferred": N, ... }
 */

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.8';

import {
  aggregateTicketOutcomes,
  buildExpoPushMessages,
  chunk,
  decideSend,
  EXPO_BATCH_SIZE,
  failedAttemptPatch,
  interpretExpoTicket,
  type ClaimedNotification,
  type ExpoPushMessage,
} from '../_shared/adapters/issue_push.ts';
import { isCronAuthorized } from '../_shared/auth.ts';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const CLAIM_LIMIT = 100;

interface DbNotificationRow {
  id: string;
  user_id: string;
  issue_id: string;
  product_id: string;
  stack_item_id: string | null;
  attempt_count: number;
  created_at: string;
  status: string;
}

interface StackFlags {
  isActive: boolean;
  watchEnabled: boolean;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405);
  }
  if (!isCronAuthorized(req)) {
    return jsonResponse({ error: 'unauthorized' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: 'server_misconfigured' }, 500);
  }

  const sb = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const ffPushTrust = await readFfPushTrust(sb);

  const stats = {
    sent: 0,
    failed: 0,
    suppressed: 0,
    deferred: 0,
    claimed: 0,
    expired: 0,
    ff_push_trust: ffPushTrust,
  };

  try {
    const { data: expiredCount, error: expErr } = await sb.rpc(
      'expire_stale_issue_notifications',
    );
    if (expErr) {
      console.error('expire_stale_issue_notifications', expErr.message);
    } else {
      stats.expired = Number(expiredCount ?? 0) || 0;
      stats.suppressed += stats.expired;
    }

    // Pause drain without burning outbox when flag is off (seed default until PR9 QA).
    if (!ffPushTrust) {
      return jsonResponse({
        ok: true,
        ...stats,
        message: 'ff_push_trust=false — claim skipped; set app_config.ff_push_trust=true after EAS QA',
      });
    }

    const { data: claimed, error: claimErr } = await sb.rpc(
      'claim_issue_notifications',
      { p_limit: CLAIM_LIMIT },
    );
    if (claimErr) {
      return jsonResponse(
        { error: 'claim_failed', detail: claimErr.message, ...stats },
        500,
      );
    }

    const rows = (claimed ?? []) as DbNotificationRow[];
    stats.claimed = rows.length;

    if (rows.length === 0) {
      return jsonResponse({ ok: true, ...stats });
    }

    const claimedMapped: ClaimedNotification[] = rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      issueId: r.issue_id,
      productId: r.product_id,
      stackItemId: r.stack_item_id,
      attemptCount: r.attempt_count ?? 0,
      createdAt: r.created_at,
    }));

    const issueIds = [...new Set(claimedMapped.map((c) => c.issueId))];
    const productIds = [...new Set(claimedMapped.map((c) => c.productId))];
    const userIds = [...new Set(claimedMapped.map((c) => c.userId))];
    const stackIds = claimedMapped
      .map((c) => c.stackItemId)
      .filter((id): id is string => Boolean(id));

    const [issuesRes, productsRes, devicesRes, stacksRes] = await Promise.all([
      sb.from('issues').select('id, status').in('id', issueIds),
      sb.from('products').select('id, name').in('id', productIds),
      sb
        .from('user_devices')
        .select('user_id, expo_push_token, is_active')
        .in('user_id', userIds)
        .eq('is_active', true),
      stackIds.length > 0
        ? sb
            .from('user_stack_items')
            .select('id, is_active, watch_enabled')
            .in('id', stackIds)
        : Promise.resolve({ data: [] as Array<Record<string, unknown>>, error: null }),
    ]);

    if (issuesRes.error) throw new Error(`issues_load: ${issuesRes.error.message}`);
    if (productsRes.error) throw new Error(`products_load: ${productsRes.error.message}`);
    if (devicesRes.error) throw new Error(`devices_load: ${devicesRes.error.message}`);
    if (stacksRes.error) throw new Error(`stacks_load: ${stacksRes.error.message}`);

    const issueStatus = new Map(
      (issuesRes.data ?? []).map((i) => [i.id as string, String(i.status)]),
    );
    const productName = new Map(
      (productsRes.data ?? []).map((p) => [p.id as string, String(p.name ?? '')]),
    );
    const tokensByUser = new Map<string, string[]>();
    for (const d of devicesRes.data ?? []) {
      const uid = d.user_id as string;
      const tok = d.expo_push_token as string;
      if (!tok) continue;
      const list = tokensByUser.get(uid) ?? [];
      list.push(tok);
      tokensByUser.set(uid, list);
    }

    const stackById = new Map<string, StackFlags>();
    for (const s of stacksRes.data ?? []) {
      stackById.set(s.id as string, {
        isActive: Boolean(s.is_active),
        watchEnabled: Boolean(s.watch_enabled),
      });
    }

    // Fallback when stack_item_id is null: active stack for (user, product)
    const needFallback = claimedMapped.filter((c) => !c.stackItemId || !stackById.has(c.stackItemId));
    const stackByUserProduct = new Map<string, StackFlags>();
    if (needFallback.length > 0) {
      const { data: fbStacks, error: fbErr } = await sb
        .from('user_stack_items')
        .select('user_id, product_id, is_active, watch_enabled')
        .in(
          'user_id',
          [...new Set(needFallback.map((c) => c.userId))],
        )
        .in(
          'product_id',
          [...new Set(needFallback.map((c) => c.productId))],
        )
        .eq('is_active', true);
      if (fbErr) throw new Error(`stack_fallback: ${fbErr.message}`);
      for (const s of fbStacks ?? []) {
        const key = `${s.user_id}|${s.product_id}`;
        const flags: StackFlags = {
          isActive: Boolean(s.is_active),
          watchEnabled: Boolean(s.watch_enabled),
        };
        const prev = stackByUserProduct.get(key);
        if (!prev || (flags.watchEnabled && !prev.watchEnabled)) {
          stackByUserProduct.set(key, flags);
        }
      }
    }

    type PendingSend = {
      row: ClaimedNotification;
      tokens: string[];
      productName: string;
    };
    const toSend: PendingSend[] = [];

    for (const row of claimedMapped) {
      let stackActive: boolean | null = null;
      let watchEnabled: boolean | null = null;

      if (row.stackItemId && stackById.has(row.stackItemId)) {
        const s = stackById.get(row.stackItemId)!;
        stackActive = s.isActive;
        watchEnabled = s.watchEnabled;
      } else {
        const s = stackByUserProduct.get(`${row.userId}|${row.productId}`);
        if (s) {
          stackActive = s.isActive;
          watchEnabled = s.watchEnabled;
        } else {
          stackActive = false;
          watchEnabled = false;
        }
      }

      const decision = decideSend({
        issueStatus: issueStatus.get(row.issueId) ?? 'unknown',
        stackActive,
        watchEnabled,
        tokens: tokensByUser.get(row.userId) ?? [],
        createdAt: row.createdAt,
        ffPushTrust,
      });

      if (decision.action === 'suppress') {
        await sb
          .from('issue_notifications')
          .update({
            status: 'suppressed',
            suppress_reason: decision.reason,
            error_message: decision.reason,
          })
          .eq('id', row.id)
          .eq('status', 'sending');
        stats.suppressed++;
        continue;
      }

      if (decision.action === 'defer') {
        await sb
          .from('issue_notifications')
          .update({
            status: 'pending',
            next_attempt_at: decision.nextAttemptAtIso,
            error_message: 'no_device',
          })
          .eq('id', row.id)
          .eq('status', 'sending');
        stats.deferred++;
        continue;
      }

      if (decision.action === 'skip') {
        await sb
          .from('issue_notifications')
          .update({
            status: 'pending',
            next_attempt_at: new Date().toISOString(),
            error_message: decision.reason,
          })
          .eq('id', row.id)
          .eq('status', 'sending');
        stats.deferred++;
        continue;
      }

      toSend.push({
        row,
        tokens: decision.tokens,
        productName: productName.get(row.productId) ?? '',
      });
    }

    type MsgMeta = { notifId: string; token: string };
    const messages: ExpoPushMessage[] = [];
    const metas: MsgMeta[] = [];

    for (const item of toSend) {
      const built = buildExpoPushMessages({
        tokens: item.tokens,
        productId: item.row.productId,
        issueId: item.row.issueId,
        productName: item.productName,
      });
      for (let i = 0; i < built.length; i++) {
        messages.push(built[i]!);
        metas.push({ notifId: item.row.id, token: item.tokens[i]! });
      }
    }

    const ticketsByNotif = new Map<
      string,
      { row: ClaimedNotification; tickets: unknown[]; tokens: string[] }
    >();
    for (const item of toSend) {
      ticketsByNotif.set(item.row.id, {
        row: item.row,
        tickets: [],
        tokens: item.tokens,
      });
    }

    const paired = messages.map((m, i) => ({ m, meta: metas[i]! }));
    for (const batch of chunk(paired, EXPO_BATCH_SIZE)) {
      const payload = batch.map((b) => b.m);
      let tickets: unknown[] = [];
      try {
        tickets = await sendExpoPush(payload);
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'expo_http_error';
        for (const b of batch) {
          const group = ticketsByNotif.get(b.meta.notifId);
          if (group) {
            group.tickets.push({
              status: 'error',
              message: msg,
              details: { error: 'transient' },
            });
          }
        }
        continue;
      }

      for (let i = 0; i < batch.length; i++) {
        const b = batch[i]!;
        const ticket = tickets[i] ?? {
          status: 'error',
          message: 'missing_ticket',
        };
        const group = ticketsByNotif.get(b.meta.notifId);
        if (group) group.tickets.push(ticket);
      }
    }

    for (const [, group] of ticketsByNotif) {
      const interpreted = group.tickets.map(interpretExpoTicket);
      const agg = aggregateTicketOutcomes(interpreted);

      if (agg.deactivateTokens) {
        const dnrTokens = group.tokens.filter((_, i) => {
          const r = interpreted[i];
          return r && !r.ok && r.kind === 'DeviceNotRegistered';
        });
        const tokensToOff = dnrTokens.length > 0 ? dnrTokens : group.tokens;
        await sb
          .from('user_devices')
          .update({ is_active: false })
          .eq('user_id', group.row.userId)
          .in('expo_push_token', tokensToOff);
      }

      if (agg.outcome === 'sent') {
        await sb
          .from('issue_notifications')
          .update({
            status: 'sent',
            sent_at: new Date().toISOString(),
            expo_ticket_id: agg.expoTicketId,
            error_message: null,
            suppress_reason: null,
          })
          .eq('id', group.row.id)
          .eq('status', 'sending');
        stats.sent++;
        continue;
      }

      if (agg.outcome === 'suppressed') {
        await sb
          .from('issue_notifications')
          .update({
            status: 'suppressed',
            suppress_reason: agg.suppressReason,
            error_message: agg.errorMessage,
          })
          .eq('id', group.row.id)
          .eq('status', 'sending');
        stats.suppressed++;
        continue;
      }

      const patch = failedAttemptPatch(
        group.row.attemptCount,
        agg.errorMessage ?? 'send_failed',
      );
      await sb
        .from('issue_notifications')
        .update({
          status: patch.status,
          attempt_count: patch.attempt_count,
          next_attempt_at: patch.next_attempt_at,
          error_message: patch.error_message,
          suppress_reason: patch.suppress_reason,
        })
        .eq('id', group.row.id)
        .eq('status', 'sending');
      if (patch.status === 'suppressed') stats.suppressed++;
      else stats.failed++;
    }

    return jsonResponse({ ok: true, ...stats });
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    console.error('issue-push failed', detail);
    return jsonResponse({ error: 'issue_push_failed', detail, ...stats }, 500);
  }
});

async function readFfPushTrust(sb: SupabaseClient): Promise<boolean> {
  const { data, error } = await sb
    .from('app_config')
    .select('value')
    .eq('key', 'ff_push_trust')
    .maybeSingle();
  if (error || data == null) {
    // Missing config: allow send (enqueue is Confirmed-only). Ops sets false to pause.
    return true;
  }
  const v = data.value;
  if (v === false || v === 'false' || v === 0 || v === '0') return false;
  if (v === true || v === 'true' || v === 1 || v === '1') return true;
  if (typeof v === 'boolean') return v;
  return Boolean(v);
}

async function sendExpoPush(messages: ExpoPushMessage[]): Promise<unknown[]> {
  if (messages.length === 0) return [];
  const res = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(messages),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`expo_http_${res.status}:${text.slice(0, 200)}`);
  }
  const json = (await res.json()) as { data?: unknown };
  if (Array.isArray(json.data)) return json.data;
  if (json.data) return [json.data];
  return [];
}
