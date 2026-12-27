# syntax=docker/dockerfile:1
#
# The api image. The build context is `api-context/`, which `lib/assemble.sh`
# fills and which holds this file as its `Dockerfile`:
#
#   package.json, pnpm-lock.yaml, pnpm-workspace.yaml
#   apps/api/{package.json,src,models}   apps/web/package.json   packages/core/{package.json,src}
#   packages/wall/{package.json,src}
#
# The workspace layout stays intact on purpose. `@vm-planner/core` and `@vm-planner/wall` export
# TypeScript source, and Node strips types only outside `node_modules`, so the
# pnpm symlink has to resolve to `packages/core` (and `packages/wall`). `pnpm deploy` would copy them
# into `node_modules` and break exactly that.

# Debian, not Alpine: `onnxruntime-node` ships glibc binaries only. The tag is exact; pinning its
# digest is still open. Bump it deliberately.
FROM node:22.23.5-bookworm-slim AS base

# The api relies on Node's type stripping, on by default from 22.18.
RUN node -e 'const [major, minor] = process.versions.node.split(".").map(Number); if (major < 22 || (major === 22 && minor < 18)) { console.error("Node >= 22.18 required, found " + process.versions.node); process.exit(1); }'

WORKDIR /app

FROM base AS deps

# Same version as `packageManager` in the root package.json.
ARG PNPM_VERSION=12.21.0
RUN npm install --global "pnpm@${PNPM_VERSION}"

# Every workspace manifest, so the lockfile matches the workspace it was made for.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
COPY packages/wall/package.json packages/wall/

# The workspace file sets `storeDir: .pnpm-store`; the flag keeps the store out of /app.
RUN pnpm install --frozen-lockfile --prod --filter @vm-planner/api... --store-dir /tmp/pnpm-store \
    && rm -rf /tmp/pnpm-store /app/.pnpm-store

FROM base AS runtime

ENV NODE_ENV=production

COPY --from=deps /app /app
COPY apps/api/src apps/api/src
COPY apps/api/models apps/api/models
COPY packages/core/src packages/core/src
COPY packages/wall/src packages/wall/src

# A named volume copies the ownership of this directory on first use, so the
# non-root user can write the rule cache under a read-only root filesystem.
RUN mkdir -p /data/cache && chown -R node:node /data

USER node

# Imports the dependencies without listening: proves type stripping resolves
# core through the pnpm symlink, and that `onnxruntime-node` and the segmentation and depth models
# load on this base image, so a broken image fails the build.
RUN node apps/api/src/main.ts --smoke

EXPOSE 8787

CMD ["node", "apps/api/src/main.ts"]
