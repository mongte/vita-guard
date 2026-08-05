# Ops: Manual issue → product link

Manual links are **Confirmed** (`link_method=manual`, `confidence=1.0` fixed) and **push-eligible** under KD23. Use only when auto-link methods cannot attach a clear product.

**Hard gate (PR8 enqueue / PR9 send):** scripts enqueue outbox only. Expo send is Edge `issue-push` (SKIP LOCKED claim). Enable `ff_push_trust` + EAS builds before expecting device delivery — see `docs/ops/eas-push.md`.

## Dual-control checklist (production push-eligible)

Before `--enqueue-push` in production:

1. **Two people:** author + reviewer agree product is the subject of the official notice.
2. **Source of truth:** open `issues.source_url` (or MFDS notice) and match product name / report_no / barcode / manufacturer.
3. **IDs verified:**
   - `issue_id` from `public.issues`
   - `product_id` from `public.products` (prefer active + searchable)
4. **Issue status** is `active` if push enqueue is intended.
5. **Audit note** recorded (`--note` and/or ticket id). Script writes `ingest_runs` (`job_name=manual-link-issue`).
6. **No clinical tone** in any user-facing copy; remote push copy remains factual + source URL (PR9).

## Script

```bash
# Plan only
npx tsx scripts/manual-link-issue.ts \
  --issue-id <uuid> \
  --product-id <uuid> \
  --dry-run

# Write link (no enqueue)
export SUPABASE_URL=...
export SUPABASE_SERVICE_ROLE_KEY=...
npx tsx scripts/manual-link-issue.ts \
  --issue-id <uuid> \
  --product-id <uuid> \
  --note "ticket-123 dual-control Alice+Bob"

# Write link + enqueue Confirmed outbox for active watch stacks
npx tsx scripts/manual-link-issue.ts \
  --issue-id <uuid> \
  --product-id <uuid> \
  --enqueue-push \
  --note "ticket-123"
```

## Emergency SQL (service role SQL editor)

```sql
-- 1) Link (Confirmed / push-eligible)
insert into public.product_issue_links (
  product_id, issue_id, link_method, confidence, manufacturer_matched
) values (
  '<product_uuid>',
  '<issue_uuid>',
  'manual',
  1.0,
  true
)
on conflict (product_id, issue_id) do update set
  link_method = excluded.link_method,
  confidence = excluded.confidence,
  manufacturer_matched = excluded.manufacturer_matched;

-- 2) Enqueue for active + watch_enabled stacks (Confirmed only; no send)
insert into public.issue_notifications (
  user_id, issue_id, product_id, stack_item_id,
  status, attempt_count, next_attempt_at
)
select
  s.user_id,
  '<issue_uuid>'::uuid,
  s.product_id,
  s.id,
  'pending',
  0,
  now()
from public.user_stack_items s
join public.issues i on i.id = '<issue_uuid>'::uuid
where s.product_id = '<product_uuid>'::uuid
  and s.is_active = true
  and s.watch_enabled = true
  and i.status = 'active'
on conflict (user_id, issue_id, product_id) do update
set
  status = 'pending',
  attempt_count = 0,
  next_attempt_at = now(),
  suppress_reason = null,
  error_message = null,
  expo_ticket_id = null,
  sent_at = null,
  stack_item_id = excluded.stack_item_id
where issue_notifications.status in ('sent', 'suppressed', 'failed');

-- 3) Audit
insert into public.ingest_runs (job_name, source_system, status, finished_at, stats, meta)
values (
  'manual-link-issue',
  'manual',
  'succeeded',
  now(),
  '{"linked":1}'::jsonb,
  jsonb_build_object(
    'issueId', '<issue_uuid>',
    'productId', '<product_uuid>',
    'note', 'emergency SQL dual-control'
  )
);
```

## Related

- Link SM unit gates: `scripts/test-issue-link.ts`
- Outbox reopen semantics: `supabase/tests/issue_outbox_reopen.md`
- Edge sync: `supabase/functions/issues-sync/`
