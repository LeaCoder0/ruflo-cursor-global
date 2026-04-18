#!/usr/bin/env bash
#
# uninstall.sh — Remove ruflo-cursor wrapper + revert MCP registrations.
# Leaves rule files alone by default; pass --purge to also delete rules
# and the Ruflo/Gitarius block from ~/.claude/CLAUDE.md.
#
set -euo pipefail

PURGE=0
[ "${1:-}" = "--purge" ] && PURGE=1

TS="$(date +%Y%m%d-%H%M%S)"

log()  { printf '\033[36m›\033[0m %s\n' "$*"; }
ok()   { printf '\033[32m✓\033[0m %s\n' "$*"; }
warn() { printf '\033[33m⚠\033[0m %s\n' "$*"; }

# Wrapper + symlinks
rm -f "$HOME/.local/bin/ruflo" "$HOME/.local/bin/ruflo-cursor"
rm -rf "$HOME/.local/share/ruflo-cursor"
ok "Removed wrapper and symlinks"

# MCP registration — remove claude-flow entry from both files
for j in "$HOME/.cursor/mcp.json" "$HOME/.claude.json"; do
  if [ -f "$j" ] && command -v jq >/dev/null 2>&1; then
    cp "$j" "$j.bak-$TS"
    jq 'if .mcpServers then .mcpServers |= del(.["claude-flow"]) else . end' "$j" \
      > "$j.tmp" && mv "$j.tmp" "$j"
    ok "Removed claude-flow MCP entry from $j (backup: $j.bak-$TS)"
  fi
done

if [ "$PURGE" -eq 1 ]; then
  log "--purge: also deleting Cursor rules and CLAUDE.md block"
  rm -f "$HOME/.cursor/rules/ruflo.mdc" "$HOME/.cursor/rules/gitarius.mdc"
  ok "Removed Cursor rules"

  CM="$HOME/.claude/CLAUDE.md"
  if [ -f "$CM" ]; then
    cp "$CM" "$CM.bak-$TS"
    awk '
      /<!-- BEGIN ruflo-cursor-global -->/ { inside=1; next }
      /<!-- END ruflo-cursor-global -->/   { inside=0; next }
      !inside { print }
    ' "$CM" > "$CM.tmp" && mv "$CM.tmp" "$CM"
    ok "Removed Ruflo/Gitarius block from ~/.claude/CLAUDE.md"
  fi
else
  warn "Rules and CLAUDE.md block left in place. Use --purge to remove them too."
fi

echo
ok "Uninstall complete."
