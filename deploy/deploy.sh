#!/usr/bin/env bash
# Deploys the tree this script is run from to a server: builds the web app,
# assembles the release, rsyncs it to /opt/vm-planner/, starts the stack and runs
# smoke.sh against the public link. Redeploys the same way; to roll back, run it
# from a checkout of an older commit (see deploy/README.md).
#
# Usage: deploy/deploy.sh [--dry-run] [--allow-dirty] <ssh-target>
#   <ssh-target>   for example root@vm.example.com
#   --dry-run      print the steps and the commit, contact nothing, build nothing
#   --allow-dirty  deploy a tree with uncommitted changes
#
# The server needs /opt/vm-planner/.env first (deploy/init-env.sh). This script
# never writes that file, never prints the access token and never uses `set -x`.
set -euo pipefail

remote_dir="/opt/vm-planner"
health_wait_seconds=120
compose_wait_seconds=300

usage() {
  echo "Usage: $0 [--dry-run] [--allow-dirty] <ssh-target>" >&2
  exit 2
}

dry_run=0
allow_dirty=0
target=""
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry_run=1 ;;
    --allow-dirty) allow_dirty=1 ;;
    -*) usage ;;
    *) [[ -z "$target" ]] || usage; target="$arg" ;;
  esac
done
[[ -n "$target" ]] || usage
# A target starting with "-" would be read as an ssh option.
[[ "$target" =~ ^[A-Za-z0-9_][A-Za-z0-9._@:-]*$ ]] || { echo "Not a valid ssh target: $target" >&2; exit 2; }

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/.." && pwd)"

ssh_options=(-o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=yes)
# ssh itself failed (exit 255). In batch mode with StrictHostKeyChecking=yes an unknown host key
# is the usual reason: it is never accepted blindly, because the secrets travel over this link.
unknown_host_hint() {
  echo "ssh failed. If it said 'Host key verification failed', the host key of $target is not in" >&2
  echo "your known_hosts file. Compare the server's fingerprint from a trusted source (the cloud console)," >&2
  echo "then add it, for example: ssh-keyscan <host> >> ~/.ssh/known_hosts (see deploy/README.md)." >&2
}
# Callers build the remote command on purpose: it only holds constants of this script.
# shellcheck disable=SC2029
remote() {
  local status=0
  ssh "${ssh_options[@]}" "$target" "$@" || status=$?
  [[ "$status" -ne 255 ]] || unknown_host_hint
  return "$status"
}

commit="$(git -C "$repo" log -1 --format='%h %s')"
if [[ -n "$(git -C "$repo" status --porcelain)" ]]; then dirty=1; else dirty=0; fi

echo "Commit: $commit"
if [[ "$dirty" -eq 1 ]]; then
  if [[ "$allow_dirty" -eq 1 ]]; then
    echo "The tree has uncommitted changes; deploying them (--allow-dirty)."
  elif [[ "$dry_run" -eq 1 ]]; then
    echo "The tree has uncommitted changes: a real run would refuse without --allow-dirty."
  else
    echo "The tree has uncommitted changes. Commit them or pass --allow-dirty." >&2
    exit 1
  fi
fi

stage=""
cleanup() {
  [[ -z "$stage" ]] || rm -rf "$stage"
}
trap cleanup EXIT

# step <description> <function>: runs the function, or only names it in a dry run.
step_number=0
step() {
  step_number=$((step_number + 1))
  if [[ "$dry_run" -eq 1 ]]; then
    echo "[$step_number] would: $1"
  else
    echo "[$step_number] $1"
    "$2"
  fi
}

check_env_file() {
  local state
  state="$(remote "if [ -f $remote_dir/.env ]; then echo present; else echo missing; fi")"
  if [[ "$state" != "present" ]]; then
    echo "$remote_dir/.env is missing on the server. Run deploy/init-env.sh first." >&2
    exit 1
  fi
}

assemble() {
  stage="$(mktemp -d)"
  "$here/lib/assemble.sh" "$stage"
  # --delete below needs a complete release, never an empty directory.
  [[ -f "$stage/compose.yaml" && -f "$stage/site/index.html" ]] || { echo "The release is incomplete." >&2; exit 1; }
}

upload() {
  # Never over .env; compose.local.yaml belongs to the local smoke stack only.
  rsync -az --delete --no-owner --no-group \
    --exclude=/.env --exclude=/compose.local.yaml \
    -e "ssh ${ssh_options[*]}" \
    "$stage/" "$target:$remote_dir/"
}

start_stack() {
  remote "cd $remote_dir && docker compose -f compose.yaml up --detach --build --wait --wait-timeout $compose_wait_seconds --remove-orphans"
  # rsync replaces the Caddyfile with a new file, but a single-file bind mount keeps
  # the old one until the container is recreated, and the admin API is off.
  remote "cd $remote_dir && docker compose -f compose.yaml up --detach --force-recreate --no-deps --wait caddy"
}

# Reads one key of the server's .env; the value goes into a variable, never to the terminal.
read_env_value() {
  remote "sed -n 's/^$1=//p' $remote_dir/.env" | head -n 1
}

smoke() {
  local site token
  site="$(read_env_value SITE_ADDRESS)"
  token="$(read_env_value ACCESS_TOKEN)"
  [[ "$site" =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ ]] || { echo "SITE_ADDRESS in the server's .env is not a host name." >&2; exit 1; }
  [[ "$token" =~ ^[A-Za-z0-9._~-]{24,}$ ]] || { echo "ACCESS_TOKEN in the server's .env is missing or malformed." >&2; exit 1; }

  # The certificate may still be issuing right after the first start.
  # A real deadline: a slow or hanging curl must not stretch the wait past it.
  local healthy=0 deadline=$((SECONDS + health_wait_seconds))
  while (( SECONDS < deadline )); do
    if curl -fsS -m 5 -o /dev/null "https://$site/api/health" 2>/dev/null; then healthy=1; break; fi
    sleep 1
  done
  [[ "$healthy" -eq 1 ]] || { echo "https://$site/api/health did not answer within ${health_wait_seconds}s." >&2; exit 1; }

  "$here/smoke.sh" "https://$site" "$token"
  echo "Deployed $commit to https://$site/"
}

step "check that $target has $remote_dir/.env" check_env_file
step "build the web app and assemble the release in a temporary directory" assemble
step "rsync the release into $target:$remote_dir/ (--delete, never .env)" upload
step "docker compose up --build --wait, then recreate caddy for a changed Caddyfile" start_stack
step "wait for https://<SITE_ADDRESS>/api/health, then run smoke.sh with the token read over ssh" smoke

if [[ "$dry_run" -eq 1 ]]; then
  echo "Dry run: nothing was contacted or built."
fi
