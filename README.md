# ruflo-cursor-global

Global integration layer that makes **Ruflo** (aka `claude-flow`) and
**Gitarius** first-class citizens in **every** Claude Code and Cursor Agent
session on a machine — without per-project setup.

It ships three things:

1. **`ruflo-cursor.mjs`** — a thin Node.js wrapper around the upstream
   `claude-flow` CLI that adds Cursor-Agent-aware flags (`--cursor`,
   `--only-cursor`, `--skip-cursor`, `--dual`), injects
   `RUFLO_AGENT_BACKEND=cursor` when the user asks for it, and extends
   `doctor` with a `cursor-agent` binary + `CURSOR_API_KEY` check.
2. **User-level agent instructions** — markdown + `.mdc` rule files that
   teach Claude Code (`~/.claude/CLAUDE.md`) and Cursor Agent
   (`~/.cursor/rules/*.mdc`) how, when, and *whether* to reach for Ruflo
   orchestration or the Gitarius Git/GitHub wrapper.
3. **User-level MCP registrations** — entries for `~/.claude.json` and
   `~/.cursor/mcp.json` that expose the `claude-flow` MCP server
   (memory, swarm, agent, task tools) to every session, from any
   working directory.

## What this gives you

- In any project, both Claude Code and Cursor Agent **know** Ruflo exists,
  what its 60+ agents are for, and when to invoke a swarm vs. handle a
  task directly.
- Multi-agent orchestration tools are available over MCP **without**
  running `ruflo init` first. Ephemeral swarms just work.
- For bigger tasks, the agent follows a documented **auto-init policy**
  (Mode A / B / C) and will propose `ruflo init --cursor` / `--dual`
  with a one-line confirmation — never silently.
- All Git/GitHub operations are routed through **Gitarius**, which
  scans for secrets before every push.

## Layout

```
ruflo-cursor-global/
├─ wrapper/
│  └─ ruflo-cursor.mjs              # Node wrapper → layered onto claude-flow
├─ claude/
│  └─ CLAUDE.md                      # Global Claude Code instructions (Ruflo + Gitarius)
├─ cursor/
│  └─ rules/
│     ├─ ruflo.mdc                   # Always-applied Cursor rule for Ruflo
│     └─ gitarius.mdc                # Always-applied Cursor rule for Gitarius
├─ mcp/
│  ├─ cursor-mcp.json                # → installs to ~/.cursor/mcp.json
│  └─ claude-json-fragment.json      # → merged into ~/.claude.json mcpServers
├─ scripts/
│  ├─ install.sh                     # Idempotent installer with backups
│  └─ uninstall.sh                   # Reversal; `--purge` also removes rules
├─ LICENSE
└─ README.md
```

## Install

### Prerequisites

- `node` >= 20
- `jq` (used by `install.sh` for JSON merging)
- `claude-flow` installed globally (`npm install -g claude-flow@alpha`)
- Optional: `cursor-agent` on `PATH` + `CURSOR_API_KEY` exported (for
  Cursor-backed headless runs)

### One-liner

```bash
git clone https://github.com/LeaCoder0/ruflo-cursor-global.git
cd ruflo-cursor-global
./scripts/install.sh
```

The installer is idempotent, makes timestamped backups (`.bak-YYYYMMDD-HHMMSS`)
before touching anything, and is safe to re-run after updates.

### Verify

```bash
ruflo-cursor doctor
```

You should see the normal `claude-flow doctor` output, followed by a
`Cursor Agent check` block. If `CURSOR_API_KEY` isn't set, it warns —
that's expected if you don't plan to run Cursor-backed headless swarms.

## Usage

The wrapper is a drop-in replacement for `claude-flow`. Anything not
explicitly intercepted passes through untouched.

### Init a project with both Claude + Cursor scaffolding

```bash
cd /path/to/project
ruflo init --cursor           # Claude (upstream) + Cursor additions
ruflo init --only-cursor      # Cursor only (deletes Claude scaffolding)
ruflo init --skip-cursor      # Claude only (pass-through)
ruflo init --dual             # Full dual-mode (Claude + Cursor)
```

### Spawn a swarm with Cursor Agent as the worker

```bash
ruflo hive-mind spawn --cursor -o "Audit this repo for unused exports"
# equivalent to:
RUFLO_AGENT_BACKEND=cursor ruflo hive-mind spawn -o "..."
```

### Use MCP tools directly from inside Claude Code / Cursor Agent

After installing, every session has access to:

- `claude-flow.swarm_init`, `claude-flow.agent_spawn`,
  `claude-flow.task_orchestrate`
- `claude-flow.memory_store`, `claude-flow.memory_retrieve`,
  `claude-flow.memory_search` (HNSW vector search, 128-dim embeddings)
- Hive-mind, hooks, and agent-pool management tools

## How the agent decides when to use Ruflo

The global instructions install an **auto-init policy** with three modes:

| Mode | When | What happens |
|------|------|--------------|
| A — Ephemeral | One-off multi-agent work, single session | Uses MCP swarm tools, touches no files in the repo |
| B — Auto-init w/ confirmation | Multi-file **and** multi-role **and** multi-session task in a real repo | Agent proposes `ruflo init`; runs it on **yes**, falls back to Mode A on **no**, stops asking on **never** |
| C — Explicit | User says "init ruflo" | Runs immediately with right flags |

The agent **never** auto-inits in `$HOME`, scratch directories,
read-only review repos, or after a "never" for the session.

## Uninstall

```bash
./scripts/uninstall.sh            # removes wrapper + MCP entries, keeps rules
./scripts/uninstall.sh --purge    # also removes Cursor rules and the
                                  # Ruflo/Gitarius block in ~/.claude/CLAUDE.md
```

Both forms make timestamped backups of any file they modify.

## Related projects

- **Ruflo** — <https://github.com/ruvnet/ruflo>
- **Ruflo-Ultimate** — local fork with Cursor-Agent backend support
- **Gitarius** — <https://github.com/LeaCoder0/gitarius> (NL Git wrapper
  with built-in secret-scanning pre-push)

## License

MIT — see [`LICENSE`](./LICENSE).
