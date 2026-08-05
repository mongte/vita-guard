# Wiki-first protocol

**Mandatory for every Vita Guard parent session and domain implementer leaf.** Knowledge SoT is `vita-guard-doc/` + `graphify-out/`. Do not invent product facts that are absent from wiki/KD.

Design ref: `docs/design-vita-guard-role-agents.md` §4.4 Shared protocol, KD-A3, KD-A14.

---

## Procedure (order matters)

### 1. Graph report first

1. Read `graphify-out/GRAPH_REPORT.md` (summary / built commit / coverage notes).
2. Compare graph built commit (if recorded) to current `git rev-parse HEAD`.
3. Prefer **related nodes only** — do not dump or re-read the entire graph.

### 2. Deeper graph exploration (optional)

If the task needs a path through the knowledge map:

```bash
graphify query "<short question>"
# or inspect graphify-out/graph.json for specific nodes
```

Still: open only the hubs/files the query points to. No whole-repo blind grep first.

### 3. Wiki hubs via MOC

1. Open `vita-guard-doc/wiki/인덱스 (MOC).md` as the start point when graph is missing or insufficient.
2. Follow `[[wikilinks]]` to **only** hubs relevant to the task (role must-read lists in each `vita-*` skill).
3. Pinpoint code paths from wiki/design notes; then open those files.

### 4. Code as runtime truth when graph is stale

See [Stale graph policy](#stale-graph-policy) below.

### 5. Facts not in wiki

- **Ask the user**, or
- Propose a wiki note with `status: review` (do not invent KD numbers, legal claims, or cascade rules).

---

## Stale graph policy

| Condition | Action |
|-----------|--------|
| Graph commit ≠ `HEAD`, or report missing/outdated | **Proceed** — do not block all reads |
| Runtime / schema / RPC / Edge behavior in question | Prefer **migrations + code** as truth |
| Summary file | Note graph staleness explicitly |
| Schema, RPC, or behavior hubs were touched by the task | Parent schedules **G-DOCS** update (checklist: `gates/g-docs.md`) |
| Routine agent use | **Do not** require semantic graphify rebuild with API keys (NG6) |

**Rule of thumb:** Stale graph is a **docs/process** problem, not a hard stop for implementers. Runtime truth = migrations + application code; wiki catches up via G-DOCS.

---

## Anti-patterns

| Don't | Do instead |
|-------|------------|
| Grep entire monorepo first | Graph report → targeted hubs → path list |
| Assume KD from memory | Open `키-결정-KD` or cited wiki note |
| Invent product policy not in wiki | Ask user or `status: review` note |
| Block on graph rebuild | Proceed with code truth + note staleness |
| Load all wiki notes every task | Only linked / role must-read hubs |

---

## Minimal checklist (paste into summary)

```markdown
### Wiki-first self-check
- [ ] Read graphify-out/GRAPH_REPORT.md (or noted missing)
- [ ] Graph freshness: fresh | stale (commit … vs HEAD …)
- [ ] Opened task-relevant wiki hubs only
- [ ] Runtime truth taken from migrations/code when graph/wiki conflict
- [ ] New facts: asked user or proposed status: review note
```

---

## Related

- `hard-constraints.md` — product KD hard stops
- `gates/g-docs.md` — when hubs must be updated
- `CLAUDE.md` — project knowledge loading order
- Role must-read hubs — each `vita-*/SKILL.md`
