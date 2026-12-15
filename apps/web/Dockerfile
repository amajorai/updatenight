FROM oven/bun:1.4.4 AS builder
WORKDIR /app
ARG NEXT_PUBLIC_SERVER_URL
ENV NEXT_PUBLIC_SERVER_URL=$NEXT_PUBLIC_SERVER_URL
# The public address of the site (canonical URLs, og:url, sitemap, robots,
# the Plausible domain). Next.js writes it into the build, so a new address
# needs a new build. Unset or empty means https://app.updatenight.com
# (DEFAULT_SITE_URL in packages/env/src/site.ts).
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
# The public Cloudflare Turnstile site key of the sign-in, sign-up and
# password link forms (apps/web/src/lib/turnstile.ts). Next.js writes it into
# the build. Unset or empty draws no widget and the forms send no token, so
# set TURNSTILE_SECRET_KEY on the API server only together with this.
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY
ENV NEXT_PUBLIC_TURNSTILE_SITE_KEY=$NEXT_PUBLIC_TURNSTILE_SITE_KEY
ENV SKIP_ENV_VALIDATION=1
COPY . .
RUN bun install --frozen-lockfile
# The checks that gate a deploy run here, on the host that builds the image: the
# repository uses no hosted CI runners. A failed check fails the build, and the
# version that is running stays up. VERIFY=0 skips them for an emergency deploy.
# verify.ts checks the web types in a process of its own; `next build` below
# skips them (apps/web/next.config.ts), so the two never share one memory cap.
ARG VERIFY=1
RUN if [ "$VERIFY" = "1" ]; then bun run scripts/verify.ts --image web; fi
# MIMALLOC_PURGE_DELAY=0 gives freed memory back at once. Without it the compiler
# still holds its peak when the page workers start, and the build can pass the
# host's memory cap (#226).
RUN cd apps/web && MIMALLOC_PURGE_DELAY=0 bun run build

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
