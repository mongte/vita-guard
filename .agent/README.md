# `.agent/` — Local agent runtime artifacts

| Field | Value |
|-------|--------|
| **Tracked** | `README.md` only (this file) |
| **Not tracked** | `handoffs/**` (gitignored) |
| **Purpose** | Ephemeral multi-agent **handoffs** and similar local session files |

## What lives here

```text
.agent/
  README.md          # this file (git-tracked)
  handoffs/          # gitignored — cross-role contract files
    <timestamp>-<from>-to-<to>.md
```

Handoff **schema** (fields, status enum, examples) is defined in:

`.claude/skills/_shared/handoff-schema.md`

Agents write handoffs under `.agent/handoffs/` during parent-orchestrated work. Do not commit secrets, real user PII, or service-role material into handoff files.

## Name collision warning (read carefully)

| Path | What it is |
|------|------------|
| **`.agent/`** (this directory) | Local Vita Guard handoffs + session artifacts |
| **`.agents/skills/`** | Some harnesses use this as a **skill root** (different product convention) |
| **`.claude/skills/`** | **This repo’s** Claude/Grok-discovered skills (`vita-*`, API skills, `_shared`) |

**Do not confuse:**

- `.agent` ≠ `.agents`
- `.agent/handoffs` is **not** a skill directory
- Skills are **not** installed under `.agent/`

If a tool looks for skills in `.agents/skills`, that is unrelated to this folder. Vita Guard Phase-1 domain skills live under **`.claude/skills/`**.

## Git policy

Root `.gitignore` includes:

```gitignore
.agent/handoffs/
```

Multi-human plans that must be reviewed in git belong under `docs/plans/**` (or PR body), not under gitignored handoffs.

## Related

- Design: `docs/design-vita-guard-role-agents.md` §4.2 layout, §6.3 git policy
- Shared protocols: `.claude/skills/_shared/`
- Review findings (different artifact): `.claude/skills/_shared/review-status-grammar.md`
