FROM oven/bun:1.2 AS builder
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile
ARG VITE_SERVER_URL
ENV VITE_SERVER_URL=$VITE_SERVER_URL
RUN cd apps/web && bun run build

FROM oven/bun:1.2-slim AS runner
WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/web/dist ./dist
EXPOSE 3001
ENV NODE_ENV=production
ENV PORT=3001
CMD ["bun", "dist/server/server.js"]
