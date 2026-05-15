FROM oven/bun:1.2 AS builder
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/web/package.json ./apps/web/
COPY apps/server/package.json ./apps/server/
COPY packages/ ./packages/
RUN bun install --frozen-lockfile
COPY . .
ARG VITE_SERVER_URL
ENV VITE_SERVER_URL=$VITE_SERVER_URL
RUN cd apps/web && bun run build

FROM node:22-alpine AS runner
WORKDIR /app
COPY --from=builder /app/apps/web/.output ./.output
EXPOSE 3001
ENV NODE_ENV=production
ENV PORT=3001
CMD ["node", ".output/server/index.mjs"]
