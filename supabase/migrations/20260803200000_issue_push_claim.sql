-- PR9: Atomic claim for issue-push (SKIP LOCKED + sending lease).
-- Service-role / Edge only — clients must not claim or send.

-- ---------------------------------------------------------------------------
-- claim_issue_notifications(p_limit)
-- 1) Reclaim stale sending leases (next_attempt_at <= now) → failed
-- 2) Claim pending|failed ready rows with FOR UPDATE SKIP LOCKED
--    → status=sending, next_attempt_at = now() + 5 minutes (lease)
-- ---------------------------------------------------------------------------
create or replace function public.claim_issue_notifications(p_limit int default 100)
returns setof public.issue_notifications
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit int := greatest(1, least(coalesce(p_limit, 100), 100));
begin
  -- Stale lease recovery (design § claim / send lease)
  update public.issue_notifications
  set status = 'failed'
  where status = 'sending'
    and next_attempt_at <= now();

  return query
  update public.issue_notifications n
  set
    status = 'sending',
    next_attempt_at = now() + interval '5 minutes'
  where n.id in (
    select id
    from public.issue_notifications
    where status in ('pending', 'failed')
      and next_attempt_at <= now()
      and attempt_count < 5
      and created_at > now() - interval '7 days'
    order by next_attempt_at, created_at
    for update skip locked
    limit v_limit
  )
  returning n.*;
end;
$$;

revoke all on function public.claim_issue_notifications(int) from public, anon, authenticated;
grant execute on function public.claim_issue_notifications(int) to service_role;

comment on function public.claim_issue_notifications(int) is
  'PR9 issue-push: claim up to p_limit outbox rows with SKIP LOCKED sending lease (service_role only).';

-- Expire aged pending/failed that never got a device (design: 7 day hold)
create or replace function public.expire_stale_issue_notifications()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  with updated as (
    update public.issue_notifications
    set
      status = 'suppressed',
      suppress_reason = coalesce(suppress_reason, 'expired_7d'),
      error_message = coalesce(error_message, 'no send within 7 days')
    where status in ('pending', 'failed', 'sending')
      and created_at <= now() - interval '7 days'
    returning 1
  )
  select count(*)::int into v_count from updated;
  return coalesce(v_count, 0);
end;
$$;

revoke all on function public.expire_stale_issue_notifications() from public, anon, authenticated;
grant execute on function public.expire_stale_issue_notifications() to service_role;
