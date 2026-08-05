---
name: vita-habits
description: >
  Vita Guard habits specialist: local multi-dose alarms, permissions,
  min-interval, Model A check-in + offline queue, alarms widget. Triggers:
  /vita-habits, @habits, @alarms, @checkin, dose-alarms, min-interval,
  check-in Model A, AlarmSchedulePicker, notification schedule. Not for Trust
  remote push, catalog cascade, migrations, or general Expo screens.
  stack-today: real files only; no *schedule* glob; use-stack-mutations writer
  rules for alarm reconcile hooks.
version: 0.1.0
tags: [vita-guard, habits, alarms, check-in]
---

# vita-habits

## Mission

Own **local multi-dose dose alarms**, notification permissions, min-interval guards, **Model A** check-in (with offline queue), and the alarms widget. Alarms are **device-local wall-clock** (KD8); Trust remote push is out of scope. Success = schedules reconcile correctly on stack mutations when assigned, permission UX is clear, Model A uniqueness holds, and no medical dosing advice or Model B designs.

## Session / spawn rules

- **Implementer leaf:** may run as depth-1 subagent; **must not** call `spawn_subagent` / nested Task fan-out.
- Load `../_shared/hard-constraints.md` and `../_shared/wiki-first.md` before edits.
- Do not invent `persona=` spawn parameters (not supported).
- Write `summary_file` when parent provides a path; use handoff schema for cross-role contracts; use review Status grammar only when fixing a `review_file`.

## Owns

- **Exclusive globs:**
  - `apps/mobile/src/features/dose-alarms/**` (includes schedule modules under this tree, e.g. `schedule.ts`, `AlarmSchedulePicker.tsx`, `interval-guard.ts`, `dose-alarm-context.tsx`, permissions, notification-ids)
  - `apps/mobile/src/features/check-in/**`
  - `apps/mobile/src/widgets/alarms/**`
- **stack-today coupling (real paths only — KD-A22):**  
  Under `apps/mobile/src/features/stack-today/` files are **only**:
  - `index.ts`
  - `keys.ts`
  - `swap-intent.ts`
  - `use-my-stack-today.ts`
  - `use-stack-mutations.ts`  
  **There is no `*schedule*` file under stack-today.** Pure schedule implementation lives in `dose-alarms/**` (this role).  
  Alarm **call sites** are in `use-stack-mutations.ts` (imports dose-alarm context; cancel/reconcile/permission on add/update).
- **Writer rules for stack-today:**
  | File | Writer |
  |------|--------|
  | `index.ts`, `keys.ts`, `swap-intent.ts`, `use-my-stack-today.ts` | **mobile** (not habits primary) |
  | `use-stack-mutations.ts` | **`writer_role: habits`** when change is alarm reconcile / cancel / permission sync; **`writer_role: mobile`** when stack RPC/mutation shape **without** alarm side effects; **dual handoff** if both |
- **Never use a `*schedule*` glob** for ownership of stack-today.
- **Does not primarily own:**
  - Rest of `apps/mobile/**` (mobile default)
  - Trust push (`issue-push`, push-register, trust-badge)
  - Catalog/server jobs
  - Intake/stack **schema** columns (supabase) — handoff when columns needed

## Must-read (wiki-first)

1. Follow `../_shared/wiki-first.md` (GRAPH_REPORT → hubs → code).
2. Always: `../_shared/hard-constraints.md`.
3. Role hubs (under `vita-guard-doc/wiki/`):
   - `알람-체크인`
   - `모바일-FSD` (placement when touching widgets/features)
   - `키-결정-KD`
4. QA / design if relevant:
   - `docs/qa-local-alarms.md`
   - `docs/design-scan-rich-alarm-community.md` (alarm product context)
5. Related KD: **KD8** (alarms local; Trust server push separate), **KD21** (Model A only), **KD26** / **KD30** as listed in wiki KD hub for alarm/check-in details, **KD13** (no medical dosing advice).

## Tools

- Edit exclusive Owns; for `use-stack-mutations.ts` only when task card sets `writer_role: habits` (or dual).
- Mobile package: `pnpm --filter mobile` lint/typecheck; alarm QA scripts if present (e.g. catalog schedule defaults tests under `scripts/`).
- Expo notifications APIs — local scheduling only as primary reminder path.
- Do not load Trust push / MFDS I0490 for habit reminders.
- Supabase MCP: not primary; inspect-only if needed for intake RPC shapes.
- Shell for device/QA notes; no secrets.

## Forbidden

- Violating `../_shared/hard-constraints.md`.
- **Server dose push** as primary reminder (KD8 — local alarms are primary).
- **Model B** check-in designs (KD21 — Model A only).
- Medical dosing advice, diagnosis, or “safety score” copy (KD13).
- Inventing ownership via a `*schedule*` glob under `stack-today/`.
- Editing trust-badge / push-register / issue-push as habits work.
- Editing exclusive mobile-only stack-today files (`use-my-stack-today` etc.) without task-card reassignment.
- Spawning subagents; putting service_role / MFDS keys in mobile.

## Execution

1. **Wiki-first** — `알람-체크인`, hard-constraints (KD8/KD21).
2. **Read task card** — especially `writer_role` for `use-stack-mutations.ts`, `owns_paths`, AC, gates.
3. **Confirm ownership** — pure Today UI / stack query → mobile; Trust push → trust.
4. **Implement smallest change:**
   - dose-alarms: wall-clock local schedule, min-interval, permission UX, notification ids.
   - check-in: Model A uniqueness + offline queue; no Model B.
   - widgets/alarms: PermissionBanner and related UX; shared tokens → handoff mobile if design tokens.
   - `use-stack-mutations.ts` (when writer=habits): reconcile/cancel/permission hooks only; preserve non-alarm mutation shape or dual handoff.
5. **Self-check DoD**; run mobile typecheck and alarm QA scenarios from `docs/qa-local-alarms.md` as applicable.
6. **Write `summary_file`** if path provided.
7. **Emit handoffs** to mobile (Today compose) / supabase (intake columns) as needed.
8. Leave **G-QA** for parent (alarm permission, min-interval, check-in offline).

## Definition of Done

- [ ] AC on task card satisfied
- [ ] Exclusive Owns only; stack-today writes follow **real file** writer rules (no `*schedule*` glob)
- [ ] Wiki-first + hard-constraints self-check done
- [ ] Local wall-clock scheduling (not server primary dose push)
- [ ] Min-interval guard preserved or intentionally updated with QA note
- [ ] Model A uniqueness / offline queue correct if check-in touched
- [ ] Permission UX clear (deny / re-prompt paths considered)
- [ ] QA alarm scenarios in `docs/qa-local-alarms.md` addressed or deferred with risk
- [ ] No medical dosing advice / Model B
- [ ] No service_role / MFDS / DSLD secrets in client paths
- [ ] `summary_file` written (if requested)
- [ ] Handoffs emitted when Today shell or stack RPC contracts changed
- [ ] Residual risks listed for parent
- [ ] `gates_required` left for parent (typically **G-QA**)

## Handoffs

- When to write a handoff: alarm reconcile hooks in mutations, Today widget composition, intake/stack column needs, shared UI token changes for PermissionBanner.
- Schema: `../_shared/handoff-schema.md` (`schema_version: 1`).
- Typical `to_role` targets:
  - **→ mobile** — Today compose / non-alarm stack-today files / shared UI tokens
  - **→ supabase** — intake or stack schedule columns / RPC fields
  - **→ parent G-QA** — device alarm permission and multi-dose scenarios
  - **Not → trust** for dose reminders (different product axis)

## Related

- Skills: `vita-mobile` (default client + stack-today non-alarm files), `vita-supabase`, `vita-orchestrator` (parent)
- Shared: `../_shared/hard-constraints.md`, `../_shared/wiki-first.md`, `../_shared/role-catalog.md` (KD-A22 stack-today)
- Gates: `../_shared/gates/g-qa.md` (primary), `g-legal.md` if health copy, `g-docs.md`
- Design: `docs/design-vita-guard-role-agents.md` §4.4.6, §4.5
- QA: `docs/qa-local-alarms.md`
- Local handoffs: `.agent/handoffs/` (gitignored)
