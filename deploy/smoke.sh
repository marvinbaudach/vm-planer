#!/usr/bin/env bash
# Checks how the demo link behaves: access gate, headers, routes.
# Runs against the local Compose stack (fake provider), the same stack in CI and
# the real server after each deploy.
#
# Usage: deploy/smoke.sh <base-url> <token>
#
# The token is only ever sent as a request path or cookie, never printed. Needs
# curl and node (22.18 or later, for smoke-payload.js).
set -euo pipefail

[[ $# -eq 2 ]] || { echo "Usage: $0 <base-url> <token>" >&2; exit 2; }
base="${1%/}"
token="$2"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
headers="$tmp/headers"
body="$tmp/body"

secure=0
[[ "$base" == https://* ]] && secure=1

failures=0
fail() {
  echo "FAIL  $1" >&2
  failures=$((failures + 1))
}
pass() { echo "ok    $1"; }

# header <name>: the value of a response header of the last request, if any.
header() {
  { grep -i "^$1:" "$headers" || true; } | head -n 1 | cut -d: -f2- | tr -d '\r' | sed 's/^ *//'
}

# probe <label> <expected-status> <path> [curl args...]
# Requests <base><path>, checks the status and the headers every response carries.
probe() {
  local label="$1" expected="$2" path="$3"
  shift 3
  local status
  if ! status="$(curl -sS -m 60 -D "$headers" -o "$body" -w '%{http_code}' "$@" "$base$path")"; then
    fail "$label: request failed"
    : >"$headers"
    : >"$body"
    return
  fi
  if [[ "$status" == "$expected" ]]; then pass "$label ($status)"; else fail "$label: expected $expected, got $status"; fi
  expect_header "$label" X-Robots-Tag "noindex, nofollow"
  expect_header "$label" X-Content-Type-Options nosniff
  expect_header "$label" Referrer-Policy no-referrer
  expect_header "$label" X-Frame-Options DENY
  if [[ -z "$(header Strict-Transport-Security)" ]]; then fail "$label: missing Strict-Transport-Security"; fi
}

# expect_header <label> <name> <value>: exact match, case-insensitive on the value.
expect_header() {
  local actual
  actual="$(header "$2")"
  if [[ "${actual,,}" != "${3,,}" ]]; then fail "$1: $2 is '$actual', expected '$3'"; fi
}

# expect_body <label> <fixed string>
expect_body() {
  if ! grep -qF -- "$2" "$body"; then fail "$1: body lacks '$2'"; fi
}

expect_cache_control() {
  if [[ "$(header Cache-Control)" != *"$2"* ]]; then fail "$1: Cache-Control is '$(header Cache-Control)', expected $2"; fi
}

wrong_token="not-the-token-of-this-link"

probe "health needs no cookie" 200 /api/health
expect_body "health" '"ok":true'

probe "no cookie gets the access page" 403 /
expect_body "access page" "Access by link only"
expect_cache_control "access page" no-store

probe "wrong cookie gets the access page" 403 / -H "Cookie: vm_access=$wrong_token"

probe "robots.txt" 200 /robots.txt
expect_body "robots.txt" "Disallow: /"

probe "wrong demo link redirects" 302 "/k/$wrong_token"
expect_header "wrong demo link" Location /wall.html
if [[ -n "$(header Set-Cookie)" ]]; then fail "wrong demo link: sets a cookie"; fi

probe "demo link redirects" 302 "/k/$token"
expect_header "demo link" Location /wall.html
cookie_line="$(header Set-Cookie)"
cookie="$(printf '%s' "$cookie_line" | sed -n 's/^vm_access=\([^;]*\).*/\1/p')"
if [[ "$cookie" != "$token" ]]; then fail "demo link: vm_access cookie missing or wrong"; fi
if [[ "$cookie_line" != *HttpOnly* ]]; then fail "demo link: cookie is not HttpOnly"; fi
if [[ "$secure" -eq 1 && "$cookie_line" != *Secure* ]]; then fail "demo link: cookie is not Secure on HTTPS"; fi
if [[ "$secure" -eq 0 && "$cookie_line" == *Secure* ]]; then fail "demo link: cookie is Secure on plain HTTP"; fi

# From here on the cookie the server handed out, not the token, authenticates.
cookie_header="Cookie: vm_access=$cookie"

probe "app with cookie" 200 / -H "$cookie_header"
expect_body "app" '<div id="root">'
expect_cache_control "app" no-cache

probe "wall configurator with cookie" 200 /wall.html -H "$cookie_header"
expect_body "wall configurator" '<div id="root">'

asset="$(grep -o 'src="/[^"]*\.js"' "$body" | head -n 1 | sed 's/^src="//; s/"$//' || true)"
if [[ -z "$asset" ]]; then
  fail "app: no script found in index.html"
else
  probe "static file with cookie" 200 "$asset" -H "$cookie_header"
  expect_cache_control "static file" no-cache
fi

probe "unknown path is 404" 404 /no-such-file.glb -H "$cookie_header"

payload="$(node "$here/smoke-payload.js")"
probe "rules without cookie" 401 /api/rules -X POST -H 'Content-Type: application/json' --data-binary "$payload"
expect_body "rules without cookie" '"code":"unauthorized"'

probe "rules with cookie" 200 /api/rules -X POST -H 'Content-Type: application/json' -H "$cookie_header" --data-binary "$payload"
expect_body "rules with cookie" '"ruleSet"'

# The stocking route is behind the cookie too; this call reaches no model.
probe "arrange without cookie" 401 /api/wall/arrange -X POST -H 'Content-Type: application/json' --data-binary '{"guideline":"","fixtures":[]}'
expect_body "arrange without cookie" '"code":"unauthorized"'

# So is the promo video route, which would otherwise cost a paid clip per call.
probe "video without cookie" 401 /api/wall/video -X POST
expect_body "video without cookie" '"code":"unauthorized"'
# The poll and the cancel are behind the cookie as well. Never a start with the cookie: against
# the real server that is a paid clip.
fake_job=00000000-0000-7000-8000-000000000000
probe "video poll without cookie" 401 "/api/wall/video/$fake_job"
expect_body "video poll without cookie" '"code":"unauthorized"'
probe "video cancel without cookie" 401 "/api/wall/video/$fake_job" -X DELETE
expect_body "video cancel without cookie" '"code":"unauthorized"'

# Render and clear are jobs as well: the start, the status, the result and the cancel are behind
# the cookie. Never a start with the cookie: against the real server that is a paid call.
for job in render clear; do
  probe "$job without cookie" 401 "/api/wall/$job" -X POST
  expect_body "$job without cookie" '"code":"unauthorized"'
  probe "$job poll without cookie" 401 "/api/wall/$job/$fake_job"
  expect_body "$job poll without cookie" '"code":"unauthorized"'
  probe "$job result without cookie" 401 "/api/wall/$job/$fake_job/result" -X POST
  expect_body "$job result without cookie" '"code":"unauthorized"'
  probe "$job cancel without cookie" 401 "/api/wall/$job/$fake_job" -X DELETE
  expect_body "$job cancel without cookie" '"code":"unauthorized"'
done

# HTTP on a real host redirects to HTTPS (skipped with an explicit port).
if [[ "$secure" -eq 1 && "${base#https://}" != *:* ]]; then
  http_status="$(curl -sS -m 30 -D "$headers" -o /dev/null -w '%{http_code}' "http://${base#https://}/" || true)"
  location="$(header Location)"
  if [[ "$http_status" =~ ^30[1278]$ && "$location" == https://* ]]; then pass "HTTP redirects to HTTPS ($http_status)"; else fail "HTTP redirect: status $http_status, Location '$location'"; fi
fi

if [[ "$failures" -gt 0 ]]; then
  echo "$failures check(s) failed." >&2
  exit 1
fi
echo "All checks passed."
