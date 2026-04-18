#!/usr/bin/env node
/**
 * ruflo-cursor — thin wrapper around the globally-installed `claude-flow`
 * binary that layers on the Cursor Agent features developed in
 * ruflo-ultimate but not yet present in the upstream npm release.
 *
 * Behavior:
 *
 *   - Most commands (`start`, `status`, `mcp`, `memory`, `swarm`, …) are
 *     forwarded to `claude-flow` unchanged.
 *
 *   - `init` is the big one: we forward to `claude-flow init` (so the
 *     Claude-specific scaffolding + MCP config still lands correctly)
 *     and then post-process the target directory with our own
 *     cursor-generator output:
 *         · AGENTS.md
 *         · .cursor/rules/ruflo.mdc
 *         · .cursor/mcp.json (derived from the just-written .mcp.json)
 *     We honor `--cursor` / `--only-cursor` / `--skip-cursor` / `--dual`.
 *
 *   - `hive-mind spawn --cursor` and `headless --backend cursor`
 *     translate to the env-var handshake (`RUFLO_AGENT_BACKEND=cursor`)
 *     that both commands already respect internally.
 *
 *   - `doctor` runs the usual health-check then appends a Cursor Agent
 *     binary check.
 *
 * This file is 100 % runtime: no compilation needed, no monorepo state,
 * no patching of the npm install. Uninstall = delete this file + the
 * symlink in ~/.local/bin.
 */

import { spawn, spawnSync } from 'node:child_process';
import { promises as fs, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const ANSI = {
  dim:    (s) => `\x1b[2m${s}\x1b[0m`,
  bold:   (s) => `\x1b[1m${s}\x1b[0m`,
  red:    (s) => `\x1b[31m${s}\x1b[0m`,
  green:  (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  cyan:   (s) => `\x1b[36m${s}\x1b[0m`,
};
const log = {
  info: (m) => process.stderr.write(`${ANSI.cyan('›')} ${m}\n`),
  ok:   (m) => process.stderr.write(`${ANSI.green('✓')} ${m}\n`),
  warn: (m) => process.stderr.write(`${ANSI.yellow('⚠')} ${m}\n`),
  err:  (m) => process.stderr.write(`${ANSI.red('✗')} ${m}\n`),
};

function which(bin) {
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [bin], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  return (r.stdout.split(/\r?\n/)[0] || '').trim() || null;
}

function forward(command, args, env = {}) {
  return new Promise((res, rej) => {
    const child = spawn(command, args, {
      stdio: 'inherit',
      env: { ...process.env, ...env },
    });
    child.on('error', rej);
    child.on('close', (code) => res(code ?? 0));
  });
}

// ---------------------------------------------------------------------------
// Cursor scaffolding generators (JS ports of our TS cursor-generator)
// ---------------------------------------------------------------------------

function generateAgentsMd({ topology = 'hierarchical', maxAgents = 10, memoryBackend = 'hybrid', mcpNames = [] }) {
  const mcpBlock = mcpNames.length === 0
    ? '_No MCP servers enabled in this project._'
    : mcpNames.map((n) => `- \`${n}\` — available via \`.cursor/mcp.json\``).join('\n');

  return `# AGENTS.md — Ruflo Project Configuration

> Canonical project-agent spec. Cursor Agent, GitHub Copilot, OpenAI Codex,
> and any other AGENTS.md-aware tool will read this file. If you also use
> Claude Code, see \`CLAUDE.md\` for the Claude-specific extended ruleset
> — it is a superset of this document.

## Project

This project uses **Ruflo** for multi-agent orchestration. Ruflo coordinates
specialized agents (coder, tester, reviewer, etc.) via an MCP server and a
hooks system.

## Runtime configuration

- **Topology**: ${topology}
- **Max concurrent agents**: ${maxAgents}
- **Memory backend**: ${memoryBackend}

## Behavioral rules (always enforced)

- Do what has been asked; nothing more, nothing less.
- **NEVER** create files unless absolutely necessary. Prefer editing existing files.
- **NEVER** proactively create \`*.md\` / README files unless explicitly requested.
- **NEVER** save working files, notes, or tests to the repo root — use the directories below.
- **ALWAYS** read a file before editing it.
- **NEVER** commit secrets, credentials, or \`.env*\` files.
- After spawning background agents, do not poll their status; wait for results.

## File organization

- \`/src\`     — source code
- \`/tests\`   — unit/integration tests
- \`/docs\`    — documentation, markdown
- \`/config\`  — configuration files
- \`/scripts\` — utility scripts
- \`/examples\`— example code

## Ruflo MCP servers

${mcpBlock}

## Running Ruflo from the Cursor CLI

Ruflo itself can drive Cursor Agent as its background worker. Set the backend
once and all headless workers (audit, optimize, testgaps, …) will run through
\`cursor-agent\` instead of \`claude\`:

\`\`\`bash
export RUFLO_AGENT_BACKEND=cursor
ruflo-cursor headless --worker audit
# or one-shot:
ruflo-cursor hive-mind spawn --cursor -o "Build a REST API"
\`\`\`

## Safety notes for Cursor Agent

- Headless/automated runs require \`CURSOR_API_KEY\` in the environment.
- Ruflo's headless executor passes \`--force --trust\` in \`permissive\`
  sandbox mode so the agent can edit files. In \`strict\` mode \`--force\`
  is dropped and the agent can only propose changes.
- Rules in \`.cursor/rules/ruflo.mdc\` are applied to every Cursor session
  and should not be edited by the agent itself.
`;
}

function generateCursorRule({ topology = 'hierarchical', maxAgents = 10 }) {
  return `---
description: Ruflo project rules (always applied)
globs:
  - "**/*"
alwaysApply: true
---

# Ruflo Project Rules

This project uses the Ruflo orchestration framework. Follow these rules in
every response.

## Absolute rules

- NEVER create files unless strictly necessary. Prefer editing.
- NEVER save files to the repo root. Use /src, /tests, /docs, /config, /scripts, /examples.
- NEVER commit secrets or .env files.
- ALWAYS read a file before editing it.
- After kicking off a Ruflo swarm, do NOT poll its status; wait for results.

## Ruflo coordination

- For complex, multi-step tasks, prefer delegating to Ruflo via MCP:
  call \`claude-flow.swarm_init\` (topology=${topology}, maxAgents=${maxAgents})
  and \`claude-flow.agent_spawn\` in one go, then \`claude-flow.task_orchestrate\`.
- For simple transforms (var→const, type annotations, import sorting),
  edit the files directly — do not involve Ruflo or any LLM.

## File scope

- Source: \`src/**\`
- Tests: \`tests/**\`, \`__tests__/**\`
- Scripts: \`scripts/**\`
- Config: \`config/**\`, root-level \`*.json\`, \`*.toml\`, \`*.yaml\`

## Do not modify

- \`.claude/**\`, \`.cursor/rules/**\`, \`AGENTS.md\`, \`CLAUDE.md\` — managed by \`ruflo init\`.
- \`package-lock.json\` / lockfiles — regenerate via the package manager.
`;
}

// ---------------------------------------------------------------------------
// init post-processor
// ---------------------------------------------------------------------------

async function writeCursorFiles(targetDir, opts) {
  const force = opts.force;
  const filesWritten = [];

  const agentsPath = join(targetDir, 'AGENTS.md');
  if (!existsSync(agentsPath) || force) {
    await fs.writeFile(agentsPath, generateAgentsMd(opts), 'utf8');
    filesWritten.push('AGENTS.md');
  } else {
    log.warn(`AGENTS.md already exists (skipping — pass --force to overwrite)`);
  }

  const rulesDir = join(targetDir, '.cursor', 'rules');
  await fs.mkdir(rulesDir, { recursive: true });
  const rulePath = join(rulesDir, 'ruflo.mdc');
  if (!existsSync(rulePath) || force) {
    await fs.writeFile(rulePath, generateCursorRule(opts), 'utf8');
    filesWritten.push('.cursor/rules/ruflo.mdc');
  } else {
    log.warn(`.cursor/rules/ruflo.mdc already exists (skipping)`);
  }

  // Reuse the .mcp.json that claude-flow init just produced (same schema).
  const srcMcp = join(targetDir, '.mcp.json');
  const dstMcp = join(targetDir, '.cursor', 'mcp.json');
  if (existsSync(srcMcp)) {
    if (!existsSync(dstMcp) || force) {
      const raw = await fs.readFile(srcMcp, 'utf8');
      await fs.writeFile(dstMcp, raw, 'utf8');
      filesWritten.push('.cursor/mcp.json');
    }
  } else {
    log.warn(`.mcp.json not found — skipping .cursor/mcp.json`);
  }

  return filesWritten;
}

async function removeClaudeFiles(targetDir) {
  const removed = [];
  for (const rel of ['CLAUDE.md', 'CLAUDE.local.md', '.claude']) {
    const p = join(targetDir, rel);
    if (existsSync(p)) {
      await fs.rm(p, { recursive: true, force: true });
      removed.push(rel);
    }
  }
  return removed;
}

async function cmdInit(args) {
  const cf = which('claude-flow');
  if (!cf) { log.err('claude-flow not installed globally. Run: npm install -g claude-flow@alpha'); return 127; }

  // Our own flags (consume before forwarding)
  const cursorMode  = args.includes('--cursor');
  const onlyCursor  = args.includes('--only-cursor');
  const skipCursor  = args.includes('--skip-cursor');
  const dual        = args.includes('--dual');
  const force       = args.includes('--force');

  const cursorFlags = new Set(['--cursor', '--only-cursor', '--skip-cursor']);
  const forwarded = args.filter((a) => !cursorFlags.has(a));

  // If the user said --only-cursor, we still need claude-flow to write
  // the runtime stuff, but strip everything Claude-specific after the fact.
  log.info(`Running ${ANSI.bold('claude-flow init')} with: ${ANSI.dim(forwarded.join(' ') || '(none)')}`);
  const code = await forward(cf, ['init', ...forwarded]);
  if (code !== 0) { log.err(`claude-flow init exited with ${code}`); return code; }

  // Decide whether to layer on Cursor files.
  const wantCursor = cursorMode || onlyCursor || dual;
  if (skipCursor) {
    log.info('Skipping Cursor scaffolding (--skip-cursor).');
    return 0;
  }
  if (!wantCursor) {
    log.info('Tip: re-run with ' + ANSI.bold('--cursor') + ' to also emit AGENTS.md and .cursor/* files.');
    return 0;
  }

  // Find target dir: --force/--minimal etc don't move us; claude-flow init
  // writes into cwd unless --target <path> is passed.
  const targetIdx = forwarded.findIndex((a) => a === '--target');
  const targetDir = targetIdx !== -1 && forwarded[targetIdx + 1]
    ? resolve(forwarded[targetIdx + 1])
    : process.cwd();

  log.info(`Writing Cursor scaffolding into ${ANSI.dim(targetDir)}`);
  const written = await writeCursorFiles(targetDir, {
    force,
    topology: 'hierarchical',
    maxAgents: 10,
    memoryBackend: 'hybrid',
    mcpNames: ['claude-flow'],
  });
  for (const f of written) log.ok(`wrote ${f}`);

  if (onlyCursor) {
    const removed = await removeClaudeFiles(targetDir);
    if (removed.length) log.info(`--only-cursor: removed ${removed.join(', ')}`);
  }

  process.stderr.write('\n' + ANSI.bold('┌─ Cursor Agent Integration ─────────────────────┐') + '\n');
  process.stderr.write('│ AGENTS.md        — cross-tool project guidance │\n');
  process.stderr.write('│ .cursor/rules/   — always-applied Cursor rule  │\n');
  process.stderr.write('│ .cursor/mcp.json — MCP servers for Cursor      │\n');
  process.stderr.write('│                                                │\n');
  process.stderr.write('│ Run: ' + ANSI.bold('ruflo-cursor headless --backend cursor') + '   │\n');
  process.stderr.write(ANSI.bold('└────────────────────────────────────────────────┘') + '\n');
  return 0;
}

// ---------------------------------------------------------------------------
// doctor — forward then append Cursor check
// ---------------------------------------------------------------------------

async function cmdDoctor(args) {
  const cf = which('claude-flow');
  if (!cf) { log.err('claude-flow not installed globally.'); return 127; }
  const code = await forward(cf, ['doctor', ...args]);

  // Append our Cursor Agent check.
  process.stderr.write('\n' + ANSI.bold('Cursor Agent check') + '\n');
  process.stderr.write('──────────────────────────────────────────────────\n');

  const ca = which('cursor-agent') || which('agent');
  if (ca) log.ok(`cursor-agent: ${ANSI.dim(ca)}`);
  else    log.warn('cursor-agent: not found — install from https://cursor.com/install');

  if (process.env.CURSOR_API_KEY) log.ok('CURSOR_API_KEY is set');
  else log.warn('CURSOR_API_KEY not set — headless runs will fail');

  process.stderr.write('\n');
  return code;
}

// ---------------------------------------------------------------------------
// hive-mind / headless — translate --cursor/--backend cursor to env var
// ---------------------------------------------------------------------------

async function cmdWithBackend(name, args) {
  const cf = which('claude-flow');
  if (!cf) { log.err('claude-flow not installed globally.'); return 127; }

  let backend = null;
  const filtered = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--cursor') { backend = 'cursor'; continue; }
    if (a === '--claude') { backend = 'claude'; continue; }
    if (a === '--backend' || a === '-B') { backend = args[++i]; continue; }
    if (a.startsWith('--backend=')) { backend = a.slice('--backend='.length); continue; }
    filtered.push(a);
  }

  const env = {};
  if (backend) {
    env.RUFLO_AGENT_BACKEND = backend;
    log.info(`Backend: ${ANSI.bold(backend)} (via RUFLO_AGENT_BACKEND)`);
    if (backend === 'cursor' && !process.env.CURSOR_API_KEY) {
      log.warn('CURSOR_API_KEY not set — Cursor Agent will refuse to run headlessly.');
    }
  }
  return forward(cf, [name, ...filtered], env);
}

// ---------------------------------------------------------------------------
// Help + dispatch
// ---------------------------------------------------------------------------

const HELP = `${ANSI.bold('ruflo-cursor')} — Cursor-Agent-aware wrapper around the global \`claude-flow\` CLI.

${ANSI.bold('Usage')}
  ruflo-cursor init [--cursor|--only-cursor|--skip-cursor|--dual] [claude-flow init flags…]
  ruflo-cursor hive-mind spawn [--cursor|--backend cursor] -o "objective"
  ruflo-cursor headless --worker <name> [--backend cursor]
  ruflo-cursor doctor            Regular doctor + Cursor Agent binary check
  ruflo-cursor <anything else>   Forwarded verbatim to \`claude-flow\`

${ANSI.bold('Cursor-specific flags added by this wrapper')}
  --cursor          Emit AGENTS.md, .cursor/rules/ruflo.mdc, .cursor/mcp.json
  --only-cursor     Same as above, and remove CLAUDE.md + .claude/ afterwards
  --skip-cursor     Do NOT emit any Cursor scaffolding
  --dual            Keep both Claude and Cursor scaffolding

${ANSI.bold('Environment')}
  CURSOR_API_KEY            required for \`cursor-agent\` headless runs
  RUFLO_AGENT_BACKEND       set automatically when you pass --cursor/--backend

${ANSI.bold('Under the hood')}
  This wrapper NEVER modifies your global claude-flow install. It forwards
  commands to \`claude-flow\` and post-processes the working directory for
  Cursor-specific outputs, and injects RUFLO_AGENT_BACKEND for the runtime
  commands that already read it.
`;

async function main() {
  const args = process.argv.slice(2);
  const sub = args[0];
  const rest = args.slice(1);

  if (!sub || sub === 'help' || sub === '--help' || sub === '-h') {
    process.stdout.write(HELP + '\n');
    return 0;
  }

  switch (sub) {
    case 'init':       return cmdInit(rest);
    case 'doctor':     return cmdDoctor(rest);
    case 'hive-mind':  return cmdWithBackend('hive-mind', rest);
    case 'headless':   return cmdWithBackend('headless', rest);
    default: {
      const cf = which('claude-flow');
      if (!cf) { log.err('claude-flow not installed globally.'); return 127; }
      return forward(cf, [sub, ...rest]);
    }
  }
}

main().then((c) => { process.exitCode = c; }).catch((e) => {
  log.err(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
});
