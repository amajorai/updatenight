FROM oven/bun:1.4.4 AS builder
WORKDIR /app
ARG NEXT_PUBLIC_SERVER_URL
ENV NEXT_PUBLIC_SERVER_URL=$NEXT_PUBLIC_SERVER_URL
ENV SKIP_ENV_VALIDATION=1
COPY . .
RUN bun install --frozen-lockfile
# The checks that gate a deploy run here, on the host that builds the image: the
# repository uses no hosted CI runners. A failed check fails the build, and the
# version that is running stays up. VERIFY=0 skips them for an emergency deploy.
# `next build` below checks the web types.
ARG VERIFY=1
RUN if [ "$VERIFY" = "1" ]; then bun run scripts/verify.ts --image web; fi
RUN cd apps/web && bun run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
ENV HOSTNAME=0.0.0.0
COPY --from=builder /app/apps/web/.next/standalone ./
COPY --from=builder /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder /app/apps/web/public ./apps/web/public
RUN chown -R node:node /app
EXPOSE 3001
USER node
CMD ["node", "apps/web/server.js"]
