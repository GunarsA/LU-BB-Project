FROM node:22-bookworm-slim

RUN corepack enable && corepack prepare pnpm@9.15.9 --activate

WORKDIR /workspace

# Copy workspace manifests first for dependency layer caching
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/core/package.json packages/core/package.json
COPY scripts/cli/package.json scripts/cli/package.json
COPY scripts/benchmark/package.json scripts/benchmark/package.json
COPY apps/web/package.json apps/web/package.json

RUN pnpm install --frozen-lockfile

COPY packages ./packages
COPY scripts ./scripts
COPY test-vectors ./test-vectors
