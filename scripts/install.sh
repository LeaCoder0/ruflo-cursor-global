#!/usr/bin/env bash
#
# install.sh — Install ruflo-cursor wrapper + global agent configs.
#
# Idempotent. Safe to re-run. Makes timestamped backups before touching
# anything. Will NOT overwrite your existing ~/.claude/CLAUDE.md or
# ~/.claude.json — it appends / merges instead.
#
set -euo pipefail

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
REPO_ROOT="$( cd "$SCRIPT_DIR/.." && pwd )"
TS="$(date +%Y%m%d-%H%M%S)"

log()  { printf '\033[36m›\033[0m %s\n' "$*"; }
ok()   { printf '\033[32m✓\033[0m %s\n' "$*"; }
warn() { printf '\033[33m⚠\033[0m %s\n' "$*"; }
err()  { printf '\033[31m✗\033[0m %s\n' "$*" >&2; }

# ---------------------------------------------------------------------------
# 1. Preflight
# ---------------------------------------------------------------------------
log "Preflight checks"

for bin in node jq; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    err "Missing required tool: $bin"
    exit 1
  fi
done

if ! command -v claude-flow >/dev/null 2>&1; then
  warn "claude-flow not found on PATH. Install it with: npm install -g claude-flow@alpha"
  warn "(The wrapper will still install, but ruflo-cursor will refuse to run until claude-flow is on PATH.)"
fi

# ---------------------------------------------------------------------------
# 2. Install the wrapper
# ---------------------------------------------------------------------------
WRAPPER_DST_DIR="$HOME/.local/share/ruflo-cursor"
BIN_DIR="$HOME/.local/bin"
mkdir -p "$WRAPPER_DST_DIR" "$BIN_DIR"

cp "$REPO_ROOT/wrapper/ruflo-cursor.mjs" "$WRAPPER_DST_DIR/ruflo-cursor.mjs"
chmod +x "$WRAPPER_DST_DIR/ruflo-cursor.mjs"
ok "Installed wrapper → $WRAPPER_DST_DIR/ruflo-cursor.mjs"

ln -sf "$WRAPPER_DST_DIR/ruflo-cursor.mjs" "$BIN_DIR/ruflo-cursor"
ln -sf "$WRAPPER_DST_DIR/ruflo-cursor.mjs" "$BIN_DIR/ruflo"
ok "Symlinked $BIN_DIR/{ruflo,ruflo-cursor}"

case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) warn "$BIN_DIR is not on PATH. Add it to your shell rc:"
     warn '  export PATH="$HOME/.local/bin:$PATH"' ;;
esac

# ---------------------------------------------------------------------------
# 3. Install Cursor Agent rules (~/.cursor/rules/*.mdc)
# ---------------------------------------------------------------------------
CURSOR_RULES="$HOME/.cursor/rules"
mkdir -p "$CURSOR_RULES"

for rule in ruflo.mdc gitarius.mdc; do
  SRC="$REPO_ROOT/cursor/rules/$rule"
  DST="$CURSOR_RULES/$rule"
  if [ -f "$DST" ] && ! cmp -s "$SRC" "$DST"; then
    cp "$DST" "$DST.bak-$TS"
    log "Backed up existing $rule → $DST.bak-$TS"
  fi
  cp "$SRC" "$DST"
  ok "Installed Cursor rule → $DST"
done

# ---------------------------------------------------------------------------
# 4. Install/merge ~/.cursor/mcp.json
# ---------------------------------------------------------------------------
CURSOR_MCP="$HOME/.cursor/mcp.json"
SRC_MCP="$REPO_ROOT/mcp/cursor-mcp.json"

if [ -f "$CURSOR_MCP" ]; then
  cp "$CURSOR_MCP" "$CURSOR_MCP.bak-$TS"
  log "Backed up existing ~/.cursor/mcp.json → $CURSOR_MCP.bak-$TS"
  # Merge claude-flow entry into existing file
  jq --slurpfile add "$SRC_MCP" '
    .mcpServers = (.mcpServers // {}) + $add[0].mcpServers
  ' "$CURSOR_MCP" > "$CURSOR_MCP.tmp" && mv "$CURSOR_MCP.tmp" "$CURSOR_MCP"
  ok "Merged claude-flow MCP into ~/.cursor/mcp.json"
else
  cp "$SRC_MCP" "$CURSOR_MCP"
  ok "Installed ~/.cursor/mcp.json"
fi

# ---------------------------------------------------------------------------
# 5. Merge claude-flow MCP entry into ~/.claude.json
# ---------------------------------------------------------------------------
CLAUDE_JSON="$HOME/.claude.json"
FRAGMENT="$REPO_ROOT/mcp/claude-json-fragment.json"

if [ -f "$CLAUDE_JSON" ]; then
  cp "$CLAUDE_JSON" "$CLAUDE_JSON.bak-$TS"
  log "Backed up ~/.claude.json → $CLAUDE_JSON.bak-$TS"
  jq --slurpfile add "$FRAGMENT" '
    .mcpServers = (.mcpServers // {}) + ($add[0].mcpServers)
  ' "$CLAUDE_JSON" > "$CLAUDE_JSON.tmp" && mv "$CLAUDE_JSON.tmp" "$CLAUDE_JSON"
  ok "Merged claude-flow MCP into ~/.claude.json"
else
  warn "~/.claude.json doesn't exist yet — Claude Code may not be installed."
  warn "Run Claude Code once, then re-run this installer."
fi

# ---------------------------------------------------------------------------
# 6. Append global instructions to ~/.claude/CLAUDE.md
# ---------------------------------------------------------------------------
CLAUDE_MD="$HOME/.claude/CLAUDE.md"
SRC_MD="$REPO_ROOT/claude/CLAUDE.md"
MARKER_BEGIN="<!-- BEGIN ruflo-cursor-global -->"
MARKER_END="<!-- END ruflo-cursor-global -->"

mkdir -p "$(dirname "$CLAUDE_MD")"

if [ -f "$CLAUDE_MD" ] && grep -qF "$MARKER_BEGIN" "$CLAUDE_MD"; then
  cp "$CLAUDE_MD" "$CLAUDE_MD.bak-$TS"
  log "Updating existing ruflo-cursor-global block in ~/.claude/CLAUDE.md"
  # Replace the fenced block
  awk -v b="$MARKER_BEGIN" -v e="$MARKER_END" '
    $0 ~ b { inside=1; print; next }
    $0 ~ e { inside=0; next }
    !inside { print }
  ' "$CLAUDE_MD" > "$CLAUDE_MD.tmp"
  {
    cat "$CLAUDE_MD.tmp"
    echo "$MARKER_BEGIN"
    cat "$SRC_MD"
    echo "$MARKER_END"
  } > "$CLAUDE_MD"
  rm -f "$CLAUDE_MD.tmp"
  ok "Refreshed Ruflo/Gitarius block in ~/.claude/CLAUDE.md"
else
  [ -f "$CLAUDE_MD" ] && cp "$CLAUDE_MD" "$CLAUDE_MD.bak-$TS" || true
  {
    [ -f "$CLAUDE_MD" ] && cat "$CLAUDE_MD" && echo
    echo "$MARKER_BEGIN"
    cat "$SRC_MD"
    echo "$MARKER_END"
  } > "$CLAUDE_MD.new"
  mv "$CLAUDE_MD.new" "$CLAUDE_MD"
  ok "Appended Ruflo/Gitarius block to ~/.claude/CLAUDE.md"
fi

# ---------------------------------------------------------------------------
# 7. Done
# ---------------------------------------------------------------------------
echo
ok "Install complete."
echo
log "Next steps:"
echo "    1. Ensure \$HOME/.local/bin is on PATH."
echo "    2. Run:   ruflo-cursor doctor"
echo "    3. (Optional) export CURSOR_API_KEY=... for headless Cursor runs."
