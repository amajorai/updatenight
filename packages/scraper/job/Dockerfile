# The ingestion job (docs/ops/ingestion-job.md): the bulk scraper with its
# locked packages and a Chromium for cover screenshots. GitHub Actions builds
# it; the server only pulls it. Build from the repository root.
FROM oven/bun:1.4.4 AS builder
WORKDIR /src
COPY . .
# Production dependencies from bun.lock and nothing else, as in
# apps/server/Dockerfile. The packages run from source, so their files are
# copied over the manifests afterwards.
RUN mkdir -p /app \
	&& cp -r package.json bun.lock patches /app/ \
	&& for f in apps/*/package.json packages/*/package.json; do mkdir -p "/app/$(dirname "$f")" && cp "$f" "/app/$f"; done \
	&& cd /app \
	&& bun install --production --frozen-lockfile --ignore-scripts --linker hoisted --filter ./packages/scraper \
	&& cp -r /src/packages/. /app/packages/

# Node is here for Playwright's installer only; the job itself runs on Bun.
FROM node:22-bookworm-slim AS runner
WORKDIR /app
COPY --from=builder /usr/local/bin/bun /usr/local/bin/bun
COPY --from=builder /app ./
# The browser build that belongs to the locked Playwright version.
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN node node_modules/playwright/cli.js install --with-deps --no-shell chromium \
	&& rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
USER node
# A missing package or browser file fails the build here, not the first run.
RUN SKIP_ENV_VALIDATION=1 bun packages/scraper/job/smoke.ts
ENTRYPOINT ["bun", "packages/scraper/src/bulk/cli.ts"]
