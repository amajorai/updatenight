FROM oven/bun:1.2 AS builder
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile
RUN cd apps/server && bun run build

FROM oven/bun:1.2-slim AS runner
WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/server/dist ./dist
EXPOSE 3000
ENV NODE_ENV=production
CMD ["bun", "run", "dist/index.mjs"]
