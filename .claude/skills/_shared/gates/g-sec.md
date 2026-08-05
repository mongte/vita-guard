# G-SEC — Security gate checklist

| Field | Value |
|-------|--------|
| **Gate ID** | G-SEC |
| **Kind** | Checklist (not a full skill) |
| **Output** | `review_file` using `../review-status-grammar.md` |
| **Blockers** | Any finding with **Severity: critical or high** still `Status: open` |
| **Writer** | Parent session inline, or depth-1 `general-purpose` leaf (not `explore`) |

Design ref: `docs/design-vita-guard-role-agents.md` §4.4.7, §8.

---

## Triggers

Run G-SEC when the change set touches any of:

- RLS policies, grants, DEFINER RPCs
- Edge function auth (`isCronAuthorized`, cron secrets, JWT checks)
- Storage policies or signed URL flows
- Key placement (Supabase privileged keys, MFDS, DSLD)
- Account delete / PII export paths
- New RPC exposed to `anon` / `authenticated`
- MCP-assisted schema or data mutations (verify human approval was recorded)

---

## Checklist

### 1. Service role & privileged keys (mobile)

- [ ] No `SERVICE_ROLE_KEY` / `service_role_key` / `SUPABASE_SERVICE_ROLE` / `supabaseServiceRole` under `apps/mobile` (matches CI)
- [ ] No service-role JWT or secret material in client bundles, Expo public env, or committed mobile config
- [ ] Grep (or CI-equivalent) clean for privileged patterns on touched mobile paths

**Finding pattern:** severity **critical** if any of the above fail.

### 2. External API keys (MFDS / DSLD) — server-only override

- [ ] No `FOODSAFETYKOREA_KEY` / MFDS secrets in `apps/mobile` or shipping client env for product paths (CI greps `FOODSAFETYKOREA_KEY|DSLD_API_KEY`)
- [ ] No `DSLD_API_KEY` in mobile product paths
- [ ] Keys only in Edge secrets / scripts env / server secret stores
- [ ] No key values in logs, summaries, handoffs, or review_file bodies

**Note:** Policy + API skills agree: Edge/scripts only. If any text still implies mobile placement, **this gate + `../hard-constraints.md` win**.

### 3. RLS & DEFINER (KD20, KD27)

- [ ] Client catalog access remains **RPC-only** where required (KD20)
- [ ] DEFINER functions not over-privileged as `postgres` when `definer_role` policy applies (KD27)
- [ ] RLS not disabled or weakened for convenience without explicit human + KD path
- [ ] New grants are least-privilege; `scripts/ci/assert_rpc_grants.sql` still meaningful if RPC surface changed

### 4. Edge auth / cron / CORS

- [ ] Domain `index.ts` still uses shared `_shared/auth.ts` / `cors.ts` patterns for cron/user routes
- [ ] Cron secrets not hardcoded in repo; not logged
- [ ] CORS not widened to `*` with credentials for privileged routes
- [ ] Account-delete and auth-sensitive functions reviewed if touched

### 5. Data / PII / Storage

- [ ] No new client path to other users’ PII without RLS proof
- [ ] Storage paths cannot list or read arbitrary user objects
- [ ] Handoffs/review fixtures use synthetic data only

### 6. Process

- [ ] Supabase MCP mutations (if any) had explicit user approval this session
- [ ] Leaf did not spawn further agents; secrets not printed
- [ ] Findings written with Status grammar (`open` by default)

---

## Severity guide

| Severity | Examples |
|----------|----------|
| critical | service_role in mobile; secrets committed; unauthenticated DEFINER write; Possible path that also leaks secrets |
| high | RLS gap on user data; cron auth bypass; keys in client env files |
| medium | Over-broad grant; missing assert_rpc_grants update |
| low | Doc-only secret-handling ambiguity |
| informational | Defense-in-depth suggestion |

---

## Execution notes

1. Optional: parent spawns `explore` for evidence only (no writes).
2. Write `review_file` with header + findings (`Status: open`).
3. Parent blocks merge/ship while CRITICAL/HIGH remain open.
4. Fix leaf updates code and sets `fixed` + `Response` (or `wontfix` with human ack for residual risk).

---

## Related

- `../hard-constraints.md`
- `../review-status-grammar.md`
- CI: `.github/workflows/ci.yml`
- Wiki: `보안-RLS`, `Edge-Functions`, `키-결정-KD`
