#!/usr/bin/env bash
set -euo pipefail

# CodexMod bootstrap:
# 1. Downloads this repository.
# 2. Installs npm dependencies when needed.
# 3. Installs Codex Components as the first CodexMod mod.
# 4. Installs the Codex Components skill for agents.
# 5. Creates ~/.codexmod/CodexMod.app and copies it into /Applications.
# 6. Prints the launch command. It does not patch or re-sign Codex.app.

REPO="${CODEXMOD_REPO:-moonmidas/CodexMod}"
REF="${CODEXMOD_REF:-main}"
DEST="${CODEXMOD_SOURCE:-$HOME/.codexmod/source}"

if ! command -v git >/dev/null 2>&1; then
  echo "git is required to install CodexMod." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20+ is required to install CodexMod." >&2
  exit 1
fi

mkdir -p "$(dirname "$DEST")"
if [ ! -d "$DEST/.git" ]; then
  echo "Cloning CodexMod into $DEST..."
  git clone "https://github.com/$REPO.git" "$DEST"
fi

echo "Updating CodexMod from $REPO@$REF..."
git -C "$DEST" fetch origin "$REF"
git -C "$DEST" checkout "$REF"

if [ ! -d "$DEST/node_modules" ]; then
  echo "Installing CodexMod dependencies..."
  npm --prefix "$DEST" install
fi

echo "Running installer. This installs Codex Components as a CodexMod mod..."
node "$DEST/scripts/install.mjs"
