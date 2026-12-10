# The docs site (docs.updatenight.com). Build context: the repository root.
# It needs no secrets at build or run time: no database, auth or API keys. The
# one build argument, NEXT_PUBLIC_SITE_URL, is optional. PORT below is a
# default, not a secret.
FROM oven/bun:1.4.4 AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# The shared env schema is not needed by the docs; never fail on a missing key.
ENV SKIP_ENV_VALIDATION=1
# The address of the web app the docs link to, written into the build. Unset
# or empty means https://app.updatenight.com (appUrl in src/lib/shared.ts).
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
COPY . .
RUN bun install --frozen-lockfile
# The checks that gate a deploy run here, on the host that builds the image: the
# repository uses no hosted CI runners. A failed check fails the build, and the
# version that is running stays up. VERIFY=0 skips them for an emergency deploy.
# `next build` below checks the docs types.
ARG VERIFY=1
RUN if [ "$VERIFY" = "1" ]; then bun run scripts/verify.ts --image fumadocs; fi
# next.config.mjs caps the build workers (experimental.cpus) so the build stays
# small on the deploy host, and this switches Turbopack's persistent build cache
# off (the stage is thrown away). "Last updated" dates come from the committed
# apps/fumadocs/content-timestamps.json: the deploy host's clone is shallow and
# this image has no git (see src/lib/content-history.ts).
ENV DOCS_DISABLE_BUILD_CACHE=1
RUN cd apps/fumadocs && bun run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3002
ENV HOSTNAME=0.0.0.0
# --chown on COPY instead of a later `chown -R`, which would store every file twice.
COPY --from=builder --chown=node:node /app/apps/fumadocs/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/fumadocs/.next/static ./apps/fumadocs/.next/static
# The standalone server serves public/ from next to server.js, but next build does
# not copy it into .next/standalone: without this line every /images/... is a 404.
COPY --from=builder --chown=node:node /app/apps/fumadocs/public ./apps/fumadocs/public
EXPOSE 3002
USER node
CMD ["node", "apps/fumadocs/server.js"]
