FROM oven/bun:1.4.4 AS builder
WORKDIR /app
COPY . .
# Production dependencies, resolved from bun.lock and nothing else. The install
# needs every workspace manifest beside the lock (or --frozen-lockfile refuses),
# so they are copied into /prod, with patches/ for bun.lock's patchedDependencies;
# --filter keeps it to the server and the
# workspace packages it uses. A rebuild therefore gets the locked versions: a
# fresh resolve once moved mongoose and mongodb past the lock and left two
# driver copies whose ObjectIds mongoose would not cast (5 Dec 2026).
# Both installs share one RUN: Bun then links files from its cache instead of
# copying them out of an older layer, which took 3 to 4 minutes.
RUN bun install --frozen-lockfile \
	&& mkdir -p /prod \
	&& cp -r package.json bun.lock patches /prod/ \
	&& for f in apps/*/package.json packages/*/package.json; do mkdir -p "/prod/$(dirname "$f")" && cp "$f" "/prod/$f"; done \
	&& cd /prod \
	&& bun install --production --frozen-lockfile --ignore-scripts --linker hoisted --filter ./apps/server
# The checks that gate a deploy run here, inside the image build on GitHub
# Actions (.github/workflows/images.yml). A failed check gives no image, and the
# version that is running stays up. VERIFY=0 skips them in a build of your own.
ARG VERIFY=1
RUN if [ "$VERIFY" = "1" ]; then bun run scripts/verify.ts --image server; fi
RUN cd apps/server && bun run build

FROM oven/bun:1.4.4-slim AS runner
WORKDIR /app
# Hoisted layout: dist/index.mjs resolves its third-party deps from /app/node_modules
# (the @updatenight/* packages are bundled into dist).
COPY --from=builder /prod/package.json ./
COPY --from=builder /prod/node_modules ./node_modules
COPY --from=builder /app/catalog-store ./catalog-store
COPY --from=builder /app/apps/mcp/src/ui/search.html ./apps/mcp/src/ui/search.html
# The font of a newsletter banner whose headline is Chinese, Japanese or Korean:
# the bundle looks for it beside dist, as packages/carousel/src/fonts.ts does.
COPY --from=builder /app/packages/carousel/assets/noto-sans-cjk-subset.woff2 ./assets/
COPY --from=builder /app/apps/server/dist ./dist
EXPOSE 3000
ENV NODE_ENV=production
ENV UPDATENIGHT_CATALOG_STORE_DIR=/app/catalog-store
USER bun
CMD ["bun", "run", "dist/index.mjs"]
