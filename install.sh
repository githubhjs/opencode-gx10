#!/usr/bin/env bash
# install.sh — lay this opencode-gx10 config + tooling into your opencode setup.
#
# What it does (idempotent, backs up anything it would overwrite):
#   1. copies opencode.json, instructions/, plugins/ into your opencode config dir
#   2. installs bin/* onto a directory on your PATH
#
# It NEVER overwrites without first moving the old file aside to <file>.bak-<ts>.
# Review opencode.json afterwards: model names, the freellmapi apiKey placeholder,
# and the ~/bin paths in the commands are examples — edit them for your box.
#
# Usage:
#   ./install.sh                 # install to the default locations
#   ./install.sh --dry-run       # print what would happen, change nothing
#   OPENCODE_CONFIG_DIR=~/x ./install.sh
#   BIN_DIR=~/.local/bin ./install.sh
set -euo pipefail

# ── where this repo lives ───────────────────────────────────────────
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# ── targets (override via env) ──────────────────────────────────────
CONFIG_DIR="${OPENCODE_CONFIG_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/opencode}"
# Prefer ~/bin if it's already on PATH, else ~/.local/bin.
default_bin="$HOME/.local/bin"
case ":$PATH:" in *":$HOME/bin:"*) default_bin="$HOME/bin";; esac
BIN_DIR="${BIN_DIR:-$default_bin}"

DRY_RUN=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1

TS="$(date +%Y%m%d-%H%M%S)"
say() { printf '%s\n' "$*"; }
run() { if [ "$DRY_RUN" = 1 ]; then say "  DRY: $*"; else eval "$*"; fi; }

# Copy src→dst, backing up an existing, differing dst first.
install_file() {
  local rel="$1" dst_dir="$2"
  local src="$SRC/$rel" dst="$dst_dir/$(basename "$rel")"
  [ -e "$src" ] || { say "  skip (missing in repo): $rel"; return; }
  run "mkdir -p '$dst_dir'"
  if [ -e "$dst" ] && ! { [ "$DRY_RUN" = 0 ] && cmp -s "$src" "$dst"; }; then
    if [ "$DRY_RUN" = 0 ] && cmp -s "$src" "$dst"; then
      say "  unchanged: $dst"; return
    fi
    run "cp -p '$dst' '$dst.bak-$TS'"
    say "  backed up: $dst -> $dst.bak-$TS"
  fi
  run "cp -p '$src' '$dst'"
  say "  installed: $dst"
}

say "opencode-gx10 installer"
say "  repo:       $SRC"
say "  config dir: $CONFIG_DIR"
say "  bin dir:    $BIN_DIR"
[ "$DRY_RUN" = 1 ] && say "  (dry run — nothing will be written)"
say ""

say "config:"
install_file "opencode.json" "$CONFIG_DIR"

say "instructions:"
for f in "$SRC"/instructions/*; do
  [ -e "$f" ] || continue
  install_file "instructions/$(basename "$f")" "$CONFIG_DIR/instructions"
done

say "plugins:"
for f in "$SRC"/plugins/*; do
  [ -e "$f" ] || continue
  install_file "plugins/$(basename "$f")" "$CONFIG_DIR/plugins"
done

say "bin:"
for f in "$SRC"/bin/*; do
  [ -e "$f" ] || continue
  install_file "bin/$(basename "$f")" "$BIN_DIR"
  run "chmod +x '$BIN_DIR/$(basename "$f")'"
done

say ""
say "done."
case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) say "NOTE: $BIN_DIR is not on your PATH. Add it, e.g.:"
     say "      echo 'export PATH=\"$BIN_DIR:\$PATH\"' >> ~/.profile" ;;
esac
say "Next: edit $CONFIG_DIR/opencode.json for your model names and paths,"
say "then run 'opencode' (or reload its config) to pick up the agents/commands."
