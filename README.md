# VM-Planer

VM-Planer is a working prototype for planning visual merchandising on a photo of the real shop. It
is a personal project by [Marvin Baudach](https://www.linkedin.com/in/marvin-baudach). Demo video
and walkthrough: [marvinbaudach.github.io/vm-planer](https://marvinbaudach.github.io/vm-planer/).

1. **Prepare the photo:** mark the brand's area in a photo of the shop and clear the old stock.
2. **Build the wall:** choose a brand and its guideline in plain language. A language model stocks
   the fixtures and gives a reason for every placement; everything can be changed by hand.
3. **Render:** the sketch becomes a picture of the dressed wall, which is checked against the
   sketch, plus a stocking guide with a parts list per fixture.

The wall configurator is `wall.html`. `index.html` is an earlier 3D planner of a whole store.

## Layout

```
packages/core   the 3D planner's model: schemas, store formats, deterministic solver, reasons
packages/wall   the wall configurator's model: schemas, fixture rules, sample collections
apps/web        Vite and React: both pages
apps/api        Node and Hono: model calls, image jobs, depth and outline measurement
pipeline/       offline asset tooling, a standalone project with its own lockfile
deploy/         Docker, Caddy with the access gate, deploy and smoke scripts
```

## Commands

The pnpm version is pinned in `package.json`.

```
pnpm install
pnpm typecheck
pnpm lint
pnpm test
pnpm format:check
pnpm check          # all of the above in sequence
pnpm dev            # web (port 5173) and api (port 8787) together

pnpm --filter @vm-planner/web dev
pnpm --filter @vm-planner/web build
pnpm --filter @vm-planner/api dev
pnpm --filter @vm-planner/api start
```

The api is configured through environment variables; see
[`apps/api/.env.example`](apps/api/.env.example).

`pipeline/` is a standalone project with its own lockfile; see its README.

## Deploy

The demo link runs on one small server behind Caddy. The runbook is
[`deploy/README.md`](deploy/README.md); the commands:

```
deploy/local-smoke.sh                          # whole stack on 127.0.0.1:8080 (needs Docker)
deploy/init-env.sh <ssh-target> <site-address> # writes the server's .env once
deploy/deploy.sh [--dry-run] <ssh-target>      # builds, uploads, starts, smoke-tests
deploy/smoke.sh <base-url> <token>             # the checks against any running stack
```

## Credits

The studio lighting uses the HDRI "Photo Studio Loft Hall" by Sergej Majboroda, from
[Poly Haven](https://polyhaven.com/a/photo_studio_loft_hall), CC0.

The sample brands (BOSS, Max Mara, Ralph Lauren, Akris) are trademarks of their owners and serve as
examples only. This project is not connected to any of them.
