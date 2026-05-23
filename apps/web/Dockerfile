FROM oven/bun:1.2 AS builder
WORKDIR /app
ARG NEXT_PUBLIC_SERVER_URL
ENV NEXT_PUBLIC_SERVER_URL=$NEXT_PUBLIC_SERVER_URL
ENV SKIP_ENV_VALIDATION=1
COPY . .
RUN bun install --frozen-lockfile
RUN cd apps/web && bun run build

FROM oven/bun:1.2-slim AS runner
WORKDIR /app
COPY --from=builder /app/package.json ./
COPY --from=builder /app/bun.lock ./
COPY --from=builder /app/apps/web/package.json ./apps/web/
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
RUN bun install --production --ignore-scripts
COPY --from=builder /app/apps/web/.next ./apps/web/.next
COPY --from=builder /app/apps/web/public ./apps/web/public
COPY --from=builder /app/apps/web/next.config.ts ./apps/web/next.config.ts
EXPOSE 3001
ENV NODE_ENV=production
ENV PORT=3001
WORKDIR /app/apps/web
CMD ["bun", "run", "start"]
