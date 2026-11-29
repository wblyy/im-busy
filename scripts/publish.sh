#!/usr/bin/env bash
# Publish the built site to the `main` branch, which GitHub Pages serves.
#
#   dev  = source of truth
#   main = build output only (never hand-edited)
#
# Usage: scripts/publish.sh ["commit message"]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
MSG="${1:-deploy: $(date '+%Y-%m-%d %H:%M')}"

[ "$(git rev-parse --abbrev-ref HEAD)" = "dev" ] || { echo "publish from the dev branch"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "working tree is dirty; commit first"; exit 1; }

npm run build
SOURCE_SHA="$(git rev-parse --short HEAD)"
WORKTREE="$(mktemp -d)"
trap 'git worktree remove --force "$WORKTREE" 2>/dev/null || true; rm -rf "$WORKTREE"' EXIT

git worktree add --force "$WORKTREE" main >/dev/null
# Replace the tracked artifact wholesale; keep .git intact.
git -C "$WORKTREE" rm -r --cached . >/dev/null
find "$WORKTREE" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -R "$ROOT/dist/." "$WORKTREE/"
git -C "$WORKTREE" add -A
git -C "$WORKTREE" commit -m "$MSG (source $SOURCE_SHA)" >/dev/null
git -C "$WORKTREE" push origin main
echo "published $SOURCE_SHA → main"
