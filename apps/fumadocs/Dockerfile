# The docs site (docs.updatenight.com). Build context: the repository root.
# It needs no environment variables at build or run time: no database, auth or
# API keys. PORT below is a default, not a secret.
FROM oven/bun:1.4.4 AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN bun install --frozen-lockfile
# The checks that gate a deploy run here, on the host that builds the image: the
# repository uses no hosted CI runners. A failed check fails the build, and the
# version that is running stays up. VERIFY=0 skips them for an emergency deploy.
# `next build` below checks the docs types.
ARG VERIFY=1
RUN if [ "$VERIFY" = "1" ]; then bun run scripts/verify.ts --image fumadocs; fi
# next.config.mjs caps the build workers (experimental.cpus) so the build stays
# small on the deploy host. This image has no git, so docs pages carry no
# "Last updated" date (see source.config.ts) rather than failing the build.
RUN cd apps/fumadocs && bun run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=4000
ENV HOSTNAME=0.0.0.0
# --chown on COPY instead of a later `chown -R`, which would store every file twice.
COPY --from=builder --chown=node:node /app/apps/fumadocs/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/fumadocs/.next/static ./apps/fumadocs/.next/static
EXPOSE 4000
USER node
CMD ["node", "apps/fumadocs/server.js"]
