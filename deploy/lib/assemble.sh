#!/usr/bin/env bash
# Builds the release directory that compose and Caddy read:
#
#   <release-dir>/
#     compose.yaml  compose.local.yaml  Caddyfile
#     site/          the built web app
#     access/        the "Access by link only" page and robots.txt
#     api-context/   the api image's build context (holds api.Dockerfile as Dockerfile)
#
# Usage: deploy/lib/assemble.sh <release-dir> [--no-build]
#   --no-build   reuse an existing site/ instead of building the web app
#
# It only writes into <release-dir>; the repository stays untouched.
set -euo pipefail

usage() {
  echo "Usage: $0 <release-dir> [--no-build]" >&2
  exit 2
}

release=""
build=1
for arg in "$@"; do
  case "$arg" in
    --no-build) build=0 ;;
    -*) usage ;;
    *) [[ -z "$release" ]] || usage; release="$arg" ;;
  esac
done
[[ -n "$release" ]] || usage

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
deploy="$repo/deploy"

mkdir -p "$release"
release="$(cd "$release" && pwd)"
if [[ "$release" == "/" || "$release" == "$repo" ]]; then
  echo "Refusing to assemble into $release." >&2
  exit 2
fi

# Replace the generated parts only; anything else in the directory stays.
rm -rf "${release:?}/access" "${release:?}/api-context"
if [[ "$build" -eq 1 ]]; then
  rm -rf "${release:?}/site"
  (cd "$repo" && pnpm --filter @vm-planner/web exec vite build --outDir "$release/site" --emptyOutDir)
elif [[ ! -f "$release/site/index.html" ]]; then
  echo "--no-build needs an existing $release/site/index.html." >&2
  exit 1
fi

cp "$deploy/compose.yaml" "$deploy/compose.local.yaml" "$deploy/Caddyfile" "$release/"
cp -R "$deploy/access" "$release/access"

# The api context keeps the workspace layout: every workspace manifest (the
# lockfile has to match them) plus the sources the api imports at runtime.
context="$release/api-context"
mkdir -p "$context"
cp "$deploy/api.Dockerfile" "$context/Dockerfile"
cp "$repo/package.json" "$repo/pnpm-lock.yaml" "$repo/pnpm-workspace.yaml" "$context/"
for manifest in "$repo"/apps/*/package.json "$repo"/packages/*/package.json; do
  target="$context/${manifest#"$repo"/}"
  mkdir -p "$(dirname "$target")"
  cp "$manifest" "$target"
done
for source in apps/api/src packages/core/src packages/wall/src; do
  mkdir -p "$context/$(dirname "$source")"
  cp -R "$repo/$source" "$context/$source"
done
# The segmentation and depth models only (not their README); the glob fails the assembly when they are missing.
mkdir -p "$context/apps/api/models"
cp "$repo"/apps/api/models/*.onnx "$context/apps/api/models/"

# The containers run without DAC_OVERRIDE, so whatever they mount has to be
# readable for everyone, whatever the caller's umask is. The api build context
# is read by the image's unprivileged user, so it is covered too.
chmod -R a+rX "$release/site" "$release/access" "$release/Caddyfile" "$release/api-context"

echo "Assembled $release"
