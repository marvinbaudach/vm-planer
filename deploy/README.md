# Deploy

The demo link: one small server runs Caddy (TLS, the access gate, the static web app) and the api
(Node, in a container). The web app is built on your machine and rsynced; the api image is built on
the server from an rsynced context.

```
/opt/vm-planner/
  compose.yaml  Caddyfile  .env     the stack; .env is written once by init-env.sh
  site/                             the built web app
  access/                           the "Access by link only" page and robots.txt
  api-context/                      the api image's build context (with the segmentation and depth models)
```

Behaviour of the link:

- `https://<host>/k/<token>` sets an access cookie and opens the app. This is the link you send.
- Without the cookie every page answers 403 "Access by link only"; `/api/health` and `/robots.txt`
  answer to everyone. `/api/rules` answers 401 without the cookie.
- There is no access log on purpose, because the link carries the token in its path.

## Scripts

The scripts call `ssh` and `rsync` without `-i` and in batch mode, so your key has to be loaded in an
agent, or `<ssh-target>` has to be a `Host` alias from `~/.ssh/config` that names its `IdentityFile`.

| Script                                                      | Purpose                                                                     |
| ----------------------------------------------------------- | --------------------------------------------------------------------------- |
| `deploy/local-smoke.sh`                                     | whole stack on `http://127.0.0.1:8080` with the fake provider; needs Docker |
| `deploy/smoke.sh <base-url> <token>`                        | the checks against any running stack                                        |
| `deploy/lib/assemble.sh <release-dir> [--no-build]`         | builds the release directory the stack reads                                |
| `deploy/deploy.sh [--dry-run] [--allow-dirty] <ssh-target>` | deploys the tree it is run from                                             |
| `deploy/init-env.sh [--force] <ssh-target> <site-address>`  | writes the server's `.env` once                                             |
| `deploy/env.example`, `deploy/cloud-init.yaml`              | the keys of `.env`; the server bootstrap                                    |

## Create the server

1. Create a server with Ubuntu 24.04 (for example a Hetzner `cx23` in `fsn1`), your SSH key, and
   the contents of `deploy/cloud-init.yaml` as user data.
2. Give it a firewall that allows TCP 22, 80 and 443, UDP 443 (HTTP/3) and ICMP.
3. Trust the server's host key before the first script run. `init-env.sh` and `deploy.sh` use
   `StrictHostKeyChecking=yes`: they never accept an unknown key, because the Anthropic key and the
   access token travel over that connection. Read the SSH fingerprint from a trusted source (the
   cloud console, or the serial console output), compare it with what the server presents, and only
   then add the key:

   ```
   ssh-keyscan -t ed25519 <server> 2>/dev/null | ssh-keygen -lf -   # must equal the console's fingerprint
   ssh-keyscan -t ed25519 <server> >> ~/.ssh/known_hosts
   ```

   Without this, the scripts stop with "Host key verification failed".

4. Wait until the bootstrap has finished:

   ```
   ssh root@<server> cloud-init status --wait
   ```

   It installs Docker and the Compose plugin from Docker's apt repository, rotates container logs
   (10 MB, 3 files), turns password logins off, enables unattended upgrades and creates
   `/opt/vm-planner`.

## Point a host name at it

Create an `A` record (for example `vm.<your-domain>`) with the server's IPv4 address. Caddy asks for
its certificate when it first starts, so the record has to resolve by then.

Until the record exists, `<ip-with-dashes>.sslip.io` (for example `203-0-113-7.sslip.io`) resolves to
the server and serves a rehearsal.

## Write the server's `.env`

Run this yourself, in your own terminal. It asks for the Anthropic key (nothing is echoed),
generates the access token and prints the demo link once. Copy the link; the token is not shown again.

```
deploy/init-env.sh root@<server> <host>
```

It refuses to overwrite an existing `.env` without `--force`. The file is created with mode 600 and
holds `SITE_ADDRESS`, `ACCESS_TOKEN` and `ANTHROPIC_API_KEY`; `deploy/env.example` lists the
optional keys (model, rate limits), which you add by hand on the server.

## Deploy and redeploy

From a clean checkout of the commit you want online (the web app is built from that tree):

```
deploy/deploy.sh --dry-run root@<server>   # prints the plan, contacts nothing
deploy/deploy.sh root@<server>
```

It refuses a dirty tree (`--allow-dirty` overrides) and a server without `.env`, prints the commit,
builds the web app, rsyncs the release into `/opt/vm-planner/` (with `--delete`, but never over
`.env`), runs `docker compose up --build --wait`, recreates the Caddy container so a changed
Caddyfile takes effect, waits for `https://<host>/api/health` and runs `smoke.sh` with the token it
reads from the server's `.env` (it never prints it). The first deploy takes a few minutes, because
the api image is built on the server.

## Roll back

`deploy.sh` deploys the tree it is run from, so roll back by deploying an older commit from a
separate checkout:

```
git worktree add ../vm-planner-rollback <commit>
(cd ../vm-planner-rollback && pnpm install --frozen-lockfile)
../vm-planner-rollback/deploy/deploy.sh root@<server>
git worktree remove ../vm-planner-rollback
```

## Rotate the token

```
deploy/init-env.sh --force root@<server> <host>
ssh root@<server> 'cd /opt/vm-planner && docker compose up --detach'
```

`--force` asks for the Anthropic key again and creates a new token. It rewrites only the three keys
above, so add any optional keys (model, rate limits) again by hand. The second command recreates the
containers with the new values (`docker compose restart` would not re-read `.env`). The old link and
every cookie stop working; send the new link.

## Logs and status

```
ssh root@<server> 'cd /opt/vm-planner && docker compose ps'
ssh root@<server> 'cd /opt/vm-planner && docker compose logs --tail 100 api caddy'
```

Caddy keeps no access log. Compose collects what the containers write to their output.

## Check the link

```
deploy/smoke.sh https://<host> <token>
```

`deploy/local-smoke.sh` runs the same checks against a throwaway local stack with the fake model
provider, and CI runs it on every pull request.
