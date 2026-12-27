#!/usr/bin/env bash
# Assembles the release, starts the Compose stack with the local override (HTTP
# on 127.0.0.1:8080, fake provider), runs smoke.sh against it and tears the stack
# down again. Needs a running Docker daemon; CI runs it as well.
#
# Usage: deploy/local-smoke.sh
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
project="vm-planner-smoke"
base_url="http://127.0.0.1:8080"
wait_seconds=60

work="$(mktemp -d)"
release="$work/release"
env_file="$work/smoke.env"
# 40 hex characters: valid for the api (24+ characters from A-Za-z0-9._~-).
token="$(openssl rand -hex 20)"
# Only the env file is private; the release must stay readable for the containers.
(umask 077 && printf 'SITE_ADDRESS=:80\nACCESS_TOKEN=%s\n' "$token" >"$env_file")

compose() {
  docker compose --project-name "$project" --project-directory "$release" \
    --env-file "$env_file" -f "$release/compose.yaml" -f "$release/compose.local.yaml" "$@"
}

cleanup() {
  status=$?
  if [[ "$status" -ne 0 ]]; then
    compose logs --no-color --tail 60 >&2 || true
  fi
  compose down --volumes --remove-orphans >&2 || true
  rm -rf "$work"
  exit "$status"
}
trap cleanup EXIT

docker info >/dev/null 2>&1 || { echo "The Docker daemon is not reachable." >&2; exit 1; }

"$here/lib/assemble.sh" "$release"
compose up --detach --build --wait --wait-timeout 180

# `--wait` returns when the containers run; Caddy has no health check of its own.
for _ in $(seq 1 "$wait_seconds"); do
  if curl -fsS -m 2 -o /dev/null "$base_url/api/health"; then break; fi
  sleep 1
done

"$here/smoke.sh" "$base_url" "$token"
