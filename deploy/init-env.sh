#!/usr/bin/env bash
# Writes the server's /opt/vm-planner/.env once. Run it yourself, in your own
# terminal: it asks for the Anthropic key without echo and prints the demo link
# once. The key and the token travel over ssh's stdin, never as a command line
# argument, and the file is created with mode 600.
#
# Usage: deploy/init-env.sh [--force] <ssh-target> <site-address>
#   <ssh-target>    for example root@vm.example.com
#   <site-address>  the host name of the demo link, for example vm.example.com
#   --force         replace an existing .env (a new access token; old links and
#                   cookies stop working)
#
# After --force on a running stack, apply the new values with
#   ssh <ssh-target> 'cd /opt/vm-planner && docker compose up --detach'
set -euo pipefail

remote_dir="/opt/vm-planner"
token_length=40

usage() {
  echo "Usage: $0 [--force] <ssh-target> <site-address>" >&2
  exit 2
}

force=0
positional=()
for arg in "$@"; do
  case "$arg" in
    --force) force=1 ;;
    -*) usage ;;
    *) positional+=("$arg") ;;
  esac
done
[[ "${#positional[@]}" -eq 2 ]] || usage
target="${positional[0]}"
site="${positional[1]}"

# A target starting with "-" would be read as an ssh option.
[[ "$target" =~ ^[A-Za-z0-9_][A-Za-z0-9._@:-]*$ ]] || { echo "Not a valid ssh target: $target" >&2; exit 2; }
[[ "$site" =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ ]] || { echo "Not a host name: $site" >&2; exit 2; }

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

state="$(remote "if [ -f $remote_dir/.env ]; then echo present; else echo missing; fi")"
if [[ "$state" == "present" && "$force" -ne 1 ]]; then
  echo "$remote_dir/.env already exists on $target. Pass --force to replace it." >&2
  exit 1
fi

# The prompt goes to the terminal; the key stays in a variable and is never echoed.
read -rsp "Anthropic API key (input is hidden): " api_key
echo >&2
# One printable line: nothing that could add a second variable to the file.
[[ "$api_key" =~ ^[!-~]+$ ]] || { echo "The key is empty or contains spaces or control characters." >&2; exit 1; }

# 30 random bytes give exactly 40 base64 characters; the URL-safe alphabet keeps
# the token valid for the api and inside a Caddy matcher.
token="$(openssl rand -base64 30 | tr -d '\n' | tr '+/' '-_')"
[[ "${#token}" -eq "$token_length" && "$token" =~ ^[A-Za-z0-9_-]+$ ]] || { echo "Could not generate a token." >&2; exit 1; }

printf 'SITE_ADDRESS=%s\nACCESS_TOKEN=%s\nANTHROPIC_API_KEY=%s\n' "$site" "$token" "$api_key" |
  remote "umask 077 && mkdir -p $remote_dir && cat >$remote_dir/.env.tmp && mv $remote_dir/.env.tmp $remote_dir/.env"

echo "Wrote $remote_dir/.env on $target."
echo "Demo link (shown once, keep it): https://$site/k/$token"
