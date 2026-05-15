FROM oven/bun:1.2 AS builder
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/server/package.json ./apps/server/
COPY apps/web/package.json ./apps/web/
COPY packages/ ./packages/
RUN bun install --frozen-lockfile
COPY . .
RUN cd apps/server && bun run build

FROM oven/bun:1.2-slim AS runner
WORKDIR /app
COPY --from=builder /app/apps/server/dist ./dist
EXPOSE 3000
ENV NODE_ENV=production
CMD ["bun", "run", "dist/index.mjs"]
