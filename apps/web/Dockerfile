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
# "1" shows the Add photos button on posts. Next.js writes it into the build.
# Unset or empty keeps it hidden; turn on POST_PHOTOS_ENABLED on the API first.
ARG NEXT_PUBLIC_POST_PHOTOS
ENV NEXT_PUBLIC_POST_PHOTOS=$NEXT_PUBLIC_POST_PHOTOS
ENV SKIP_ENV_VALIDATION=1
COPY . .
RUN bun install --frozen-lockfile
# The checks that gate a deploy run here, inside the image build on GitHub
# Actions (.github/workflows/images.yml). A failed check gives no image, and the
# version that is running stays up. VERIFY=0 skips them in a build of your own.
# verify.ts checks the web types in a process of its own; `next build` below
# skips them (apps/web/next.config.ts), so the two never share one memory cap.
ARG VERIFY=1
RUN if [ "$VERIFY" = "1" ]; then bun run scripts/verify.ts --image web; fi
# MIMALLOC_PURGE_DELAY=0 gives freed memory back at once. Without it the compiler
# still holds its peak when the page workers start, and the build can pass the
# host's memory cap (#226).
RUN cd apps/web && MIMALLOC_PURGE_DELAY=0 bun run build

# Debian, as the builder is. The install only holds the image library (sharp) for
# the builder's kind of Linux, so on Alpine it cannot load, and Next.js then
# serves every picture in its full original size without an error (#273).
FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
ENV HOSTNAME=0.0.0.0
# Fewer memory pools on Debian, so the picture resizer does not hold on to more
# memory than it needs.
ENV MALLOC_ARENA_MAX=2
COPY --from=builder /app/apps/web/.next/standalone ./
COPY --from=builder /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder /app/apps/web/public ./apps/web/public
RUN chown -R node:node /app
# Fails the build when the API reference pages were not traced into this image:
# their Markdown answers 500 without them (#463).
RUN test -f apps/web/content/docs/api/reference/entries.mdx
# Fails the build when Next.js could not resize a picture in this image, so a
# deploy never goes back to full size pictures unseen.
RUN node -e 'const from = require("node:fs").realpathSync("apps/web/node_modules/next/package.json"); const sharp = require("node:module").createRequire(from)("sharp"); sharp({ create: { width: 64, height: 64, channels: 3, background: "#fff" } }).resize(32).webp().toBuffer().then((out) => console.log("sharp resizes pictures:", out.length, "bytes"));'
EXPOSE 3001
USER node
CMD ["node", "apps/web/server.js"]
