<!--
  Ruflo + Gitarius — Global Agent Instructions for Claude Code.

  Install by appending this file to your existing ~/.claude/CLAUDE.md
  (the install.sh in the repo root does this idempotently).

  These sections teach any Claude Code session — in any project — how
  and when to reach for Ruflo (claude-flow) orchestration and the
  Gitarius Git/GitHub wrapper.
-->

# Ruflo (claude-flow) — Agent Orchestration, Available Everywhere

Ruflo is installed **globally** on this machine. You have access to its CLI,
its 60+ specialized agents, and its MCP server from **any** working
directory. The source project is at
`~/user/lib/own/idea/ruflo-ultimate/` (with Cursor-Agent extensions we built).

## Binaries on `$PATH`

| Command        | Role |
|----------------|------|
| `claude-flow`  | Upstream Ruflo CLI (v3.5.80). Primary entry point. |
| `ruflo`        | Alias of `ruflo-cursor` — adds Cursor-Agent-aware flags. |
| `ruflo-cursor` | Wrapper that layers `--cursor`/`--only-cursor`/`--skip-cursor`/`--dual` on top of `claude-flow`, sets `RUFLO_AGENT_BACKEND` for cursor-agent headless runs, and appends a Cursor check to `doctor`. |

`claude-flow` and `ruflo` behave identically for most commands. Use `ruflo`
by default; it's a strict superset.

## MCP server — available in every session

`claude-flow` is registered as a **user-level MCP server** (in
`~/.claude.json` for Claude Code, `~/.cursor/mcp.json` for Cursor Agent).
That means you have its tools in every session without any per-project
`.mcp.json`. Inspect what's available with:

```bash
claude-flow mcp tools         # lists every registered tool by category
claude-flow mcp status        # is the server running?
claude-flow mcp exec <tool> --args '{...}'   # one-off tool call from the shell
```

Key tool categories (all prefixed `claude-flow.*` when called via MCP):

- **Memory**:   `memory_store`, `memory_search`, `memory_get`, `memory_list`,
                `memory_delete` — project-scoped unless you pass
                `--namespace global`.
- **Swarm**:    `swarm_init` (topology, maxAgents), `swarm_status`,
                `swarm_terminate`.
- **Agents**:   `agent_spawn` (role → coder/tester/reviewer/…),
                `agent_status`, `agent_terminate`.
- **Tasks**:    `task_orchestrate`, `task_status`, `task_results`.
- **Hooks**:    `hooks_route` — route an event to the right handler.
- **Hive-mind**: `hive_init`, `hive_spawn`, `hive_task` — consensus-based
                multi-agent coordination.

If MCP tools aren't showing up in your session: `claude-flow mcp start`
from any dir, then retry. The server auto-discovers based on CWD but
works without any project scaffolding.

## When to use Ruflo (decision tree)

**Use Ruflo** when the task meets any of:

- It spans **3+ files** and would benefit from parallel agents.
- It has **naturally separate roles** (e.g. implement + test + review).
- It needs **persistent memory** across turns (`memory_store` / `memory_search`).
- The user asks for a **swarm**, **hive-mind**, **parallel agents**, or
  "coordinate X agents to…".
- It's a **long-running, multi-step pipeline** where resumability matters
  (daemon + session state).

**Do NOT use Ruflo** when:

- The task is a single edit, a single refactor, or a simple bug fix.
- You're just reading/summarizing code — no orchestration needed.

## Auto-init policy (IMPORTANT)

When the user gives you a task in a project that is **not yet
Ruflo-initialized** (no `.claude-flow/config.yaml`, no project-level
`.mcp.json` with a `claude-flow` server), pick one of three modes:

### Mode A — Ephemeral (no init)

Default for one-off multi-agent work. Run the swarm via MCP tools
(`swarm_init` → `agent_spawn` → `task_orchestrate`). Memory is
user-level (`~/.claude-flow/data/memory.db`). No files created in the
repo. Pick this for:

- Single-session tasks.
- "Audit this", "find all X", "refactor one feature".
- Anything the user frames as "just help me with this".

### Mode B — Auto-init with one-line confirmation

When **all** of the following hold, **propose** `ruflo init` and proceed
if the user agrees ("yes", "go ahead", "do it", "sure", ok"):

1. Task clearly spans **3+ files** or has **multiple roles**
   (implement + test + review / migrate + verify / phased feature work).
2. Task will likely continue across **multiple sessions** (big refactor,
   new module, phased migration) — persistent memory pays off.
3. The project looks like a real repo: has `.git` or a language
   manifest (`package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`,
   `build.gradle`, etc.). Not a scratch dir, not `$HOME`.
4. Ruflo state is absent (none of the signals in "When the session is
   already in a Ruflo-initialized project" apply).

**Confirmation template** — ask exactly once, concisely:

> This task looks like a good fit for Ruflo (multi-file + multi-role +
> persistent memory). Shall I run `ruflo init --dual` in this project?
> It creates `CLAUDE.md`, `AGENTS.md`, `.mcp.json`, `.cursor/…` and a
> project-scoped memory DB. Reply **yes** to proceed, **no** to keep
> it ephemeral, or **never** to skip this prompt for the session.

Flag selection:
- Default: `ruflo init --dual` (Claude + Cursor coverage).
- User mentions only Claude Code: `ruflo init --skip-cursor`.
- User mentions only Cursor Agent: `ruflo init --only-cursor`.
- User wants lean scaffolding: append `--minimal`; default is `--full`.

After `yes`: run the init, verify files were created, THEN start the
swarm. After `no`: fall back to Mode A silently. After `never`: remember
for the session — don't re-ask.

### Mode C — Explicit request

If the user says "init ruflo", "set up ruflo here", "run ruflo init",
or similar — just do it. No confirmation needed. Use the flag selection
rules above.

### Never auto-init in these cases

- `$HOME` or any parent-of-many-projects directory.
- A directory with no VCS marker **and** no language manifest (scratch).
- A repo the user cloned read-only / is reviewing, not authoring.
- A path inside `node_modules`, `.venv`, `dist`, etc.
- If the user has said "no" or "never" this session.

## Typical invocation patterns

### Spawn a one-shot swarm via CLI (no init required)

```bash
# Claude Code as the worker backend
ruflo hive-mind spawn --claude -o "Audit this repo for unused exports"

# Cursor Agent as the worker backend (needs CURSOR_API_KEY)
ruflo hive-mind spawn --cursor -o "Find and fix N+1 queries in src/"
```

### Initialize a project for Ruflo (see Auto-init policy above)

```bash
cd /path/to/project
ruflo init --full --dual       # Both Claude + Cursor scaffolding (default for Mode B)
ruflo init --skip-cursor       # Claude-only
ruflo init --only-cursor       # Cursor-only
ruflo init --minimal           # Lean: CLAUDE.md + .mcp.json + .claude/settings.json
```

**Do NOT run `ruflo init` in `$HOME` or any parent-of-many-projects dir** —
Ruflo state (`.claude-flow/data/memory.db`, `.claude-flow/sessions/`) is
project-scoped and should stay that way. The global user-level MCP
registration already gives you tool access everywhere.

### Use MCP tools directly from the agent

Prefer MCP over shelling out when you need structured returns:
1. `claude-flow.swarm_init` (topology `hierarchical`, maxAgents 8)
2. `claude-flow.agent_spawn` (role: coder, tester, reviewer)
3. `claude-flow.task_orchestrate` with the user's goal

Then wait — do **NOT** poll `swarm_status` in a loop; the orchestrator
notifies on completion.

### Headless workers (no user interaction)

```bash
ruflo headless --worker audit          # Claude backend
ruflo headless --worker audit --backend cursor   # Cursor Agent backend
```

Available workers (non-exhaustive): `audit`, `optimize`, `testgaps`,
`security`, `docs`, `review`.

## Memory namespaces

- **Default** (unnamespaced) → project-local (`.claude-flow/data/memory.db`
  in the nearest project root). Prefer this for code context, task
  decisions, TODOs you want to survive the session.
- **`--namespace global`** → user-level memory
  (`~/.claude-flow/data/memory.db`). Use sparingly, for truly
  cross-project knowledge (coding conventions, user preferences).
- **`--namespace <name>`** → arbitrary custom namespace; useful for
  feature branches, experiments.

## Safety / hygiene

- If you spawn agents and the user aborts mid-flight, run
  `ruflo swarm terminate --all` (or `ruflo hive-mind status` + terminate the
  specific swarm) so background workers don't keep burning tokens.
- Check `ruflo doctor` when MCP tools misbehave. The `ruflo-cursor` wrapper
  adds a `cursor-agent` binary + `CURSOR_API_KEY` check to the tail.
- Never put secrets in memory. `memory_store` is plaintext on disk.

## When the session is already in a Ruflo-initialized project

Look for these signals (in order of reliability):

1. `.claude-flow/config.yaml` — definitive; the project was `ruflo init`-ed.
2. `.mcp.json` with a `claude-flow` server entry.
3. `CLAUDE.md` (project-level) with a "Ruflo Integration" section.

If present, **respect the project's configured topology and maxAgents**
(read them from `.claude-flow/config.yaml` before calling `swarm_init`).

## Cursor Agent backend specifics

When the user wants **`cursor-agent`** as the worker (instead of Claude
Code), either:

- Set `RUFLO_AGENT_BACKEND=cursor` once in the env, OR
- Pass `--cursor` / `--backend cursor` to `ruflo hive-mind spawn` or
  `ruflo headless`.

Requirements: `cursor-agent` on `$PATH` and `CURSOR_API_KEY` exported.
`ruflo-cursor` will warn if either is missing.

# Git & GitHub Operations — ALWAYS use `gitarius`

For **any** git/GitHub operation (push, pull, clone, create-repo, commit, status,
init, set-remote), prefer the locally-built `gitarius` CLI at
`$HOME/user/lib/own/idea/gitarius/bin/gitarius.js` over calling
`git` or `gh` directly. It is a natural-language wrapper around `gh` + `git`
with a **sensitive-file filter** that runs on every push and refuses to leak
secrets, `.env` files, private keys, large blobs, etc.

Source: https://github.com/LeaCoder0/gitarius

## Mandatory usage rules

- **ALWAYS use gitarius for pushes.** Never run `git push` directly when the
  intent is to publish to a remote. Run `gitarius push` (or
  `gitarius do "push to <branch>"`) so the filter gets a chance to block
  secrets.
- **ALWAYS run `gitarius scan` before committing** anything generated by the
  agent (AI-generated configs, fixtures, migration scripts, etc. commonly
  leak real credentials).
- **Never bypass the filter** with `--no-secret-scan` unless the user
  explicitly approves it for that specific command.
- **Use `--auto-mitigate`** when the user is in a hurry and you're confident
  the blocked files are safe to `git rm --cached` + `.gitignore`.
- **If the filter blocks** with exit code `2`, STOP and show the report to
  the user. Do not try to work around it.

## Invocation styles

Either the natural-language mode:
```bash
node $HOME/user/lib/own/idea/gitarius/bin/gitarius.js do "create a private repo called foo and push"
node $HOME/user/lib/own/idea/gitarius/bin/gitarius.js do "push to main"
node $HOME/user/lib/own/idea/gitarius/bin/gitarius.js do "clone vercel/next.js"
```

…or direct subcommands:
```bash
gitarius push                     # filter, then git push (current branch)
gitarius push main -u             # set upstream on first push
gitarius scan                     # run filter only (exit 2 on blockers)
gitarius scan --scope all --json  # audit entire working tree as JSON
gitarius commit -a -m "message"
gitarius create-repo NAME --public|--private --push
gitarius doctor                   # check gh/git/cursor-agent wiring
```

Global flags: `--cwd <path>`, `--dry-run`, `-y/--yes`, `--auto-mitigate`,
`--scope <staged|tracked|all>`, `--no-secret-scan`.

If the `gitarius` bin isn't on `$PATH`, always call the full path:
`$HOME/user/lib/own/idea/gitarius/bin/gitarius.js`.

## Exit codes to interpret

| Code | Meaning | Your response |
|------|---------|---------------|
| 0    | clean / success | proceed |
| 2    | filter blockers | STOP, show report, ask the user |
| 64   | usage error     | check the command you sent |
| 127  | missing binary  | `gitarius doctor` to diagnose |
| 130  | user aborted    | do not retry automatically |

## Fixtures and test data

If you're writing test files that need example-looking credentials
<!-- gitarius:allow-secret -->
(e.g. `AKIAIOSFODNN7EXAMPLE`, fake `ghp_…` tokens, PEM headers), add an
**inline allowlist pragma** so the scanner suppresses the finding:

```ts
const FAKE = "ghp_abcdefghijklmnopqrstuvwxyz0123456789"; // gitarius:allow-secret
```

or the widely-used detect-secrets style:

```ts
const FAKE = "AKIAIOSFODNN7EXAMPLE"; // pragma: allowlist secret
```

The pragma whitelists its own line plus the one directly below it.
**Never** disable the filter globally just to silence a fixture.
