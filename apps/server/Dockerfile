FROM oven/bun:1.4.4 AS builder
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile
# The checks that gate a deploy run here, on the host that builds the image: the
# repository uses no hosted CI runners. A failed check fails the build, and the
# version that is running stays up. VERIFY=0 skips them for an emergency deploy.
ARG VERIFY=1
RUN if [ "$VERIFY" = "1" ]; then bun run scripts/verify.ts --image server; fi
RUN cd apps/server && bun run build

FROM oven/bun:1.4.4-slim AS runner
WORKDIR /app
# Copy workspace manifests for production-only install (avoids copying 2GB+ node_modules)
# Note: bun.lock not copied — partial workspace (package.json only) would cause lockfile drift
COPY --from=builder /app/package.json ./
COPY --from=builder /app/apps/server/package.json ./apps/server/
COPY --from=builder /app/packages/ai/package.json ./packages/ai/
COPY --from=builder /app/packages/analytics/package.json ./packages/analytics/
COPY --from=builder /app/packages/api/package.json ./packages/api/
COPY --from=builder /app/packages/auth/package.json ./packages/auth/
COPY --from=builder /app/packages/billing/package.json ./packages/billing/
COPY --from=builder /app/packages/config/package.json ./packages/config/
COPY --from=builder /app/packages/db/package.json ./packages/db/
COPY --from=builder /app/packages/email/package.json ./packages/email/
COPY --from=builder /app/packages/env/package.json ./packages/env/
COPY --from=builder /app/packages/icons/package.json ./packages/icons/
COPY --from=builder /app/packages/payments/package.json ./packages/payments/
COPY --from=builder /app/packages/scraper/package.json ./packages/scraper/
COPY --from=builder /app/packages/types/package.json ./packages/types/
COPY --from=builder /app/packages/ui/package.json ./packages/ui/
COPY --from=builder /app/catalog-store ./catalog-store
COPY --from=builder /app/apps/mcp/src/ui/search.html ./apps/mcp/src/ui/search.html
# Hoisted layout: dist/index.mjs resolves deps from /app/node_modules, and Bun 1.3+
# defaults workspaces to the isolated linker, which nests them under apps/server.
RUN bun install --production --ignore-scripts --linker hoisted
COPY --from=builder /app/apps/server/dist ./dist
RUN chown -R bun:bun /app
USER bun
EXPOSE 3000
ENV NODE_ENV=production
ENV UPDATENIGHT_CATALOG_STORE_DIR=/app/catalog-store
USER bun
CMD ["bun", "run", "dist/index.mjs"]
