# Moving the site address

The public address of the web app is one setting per runtime. Unset, each one means `https://app.updatenight.com` (`DEFAULT_SITE_URL` in `packages/env/src/site.ts`), so nothing changes until a setting is given. The API stays on `api.updatenight.com` (`BETTER_AUTH_URL`, `NEXT_PUBLIC_SERVER_URL`).

## Settings that carry the web address

| Setting | Runtime | When it is read |
|---------|---------|-----------------|
| `NEXT_PUBLIC_SITE_URL` | Web (`apps/web/Dockerfile` build argument): canonical URLs, og:url, the sitemap, the Plausible domain | Build time, so a new address needs a new image |
| `NEXT_PUBLIC_SITE_URL` | Docs (`apps/fumadocs/Dockerfile` build argument): links from the docs to the app | Build time |
| `SITE_URL` | Server: sitemap, robots, news feed, IndexNow, links in mails | Run time, on every use |
| `DEALS_PUBLIC_SITE_URL` | Deal invite links of the operator command `bun run bulk deal-invites` | Run time; unset falls back to `SITE_URL` |
| `CORS_ORIGIN` | Server: the allowed browser origin, the device sign-in page, the return address of deal and sponsorship checkouts | Run time |
| `POLAR_SUCCESS_URL` | Server: the page Polar returns to after a checkout | Run time |
| `VITE_SITE_URL`, `EXPO_PUBLIC_SITE_URL` | web-tanstack and the phone app | Build time |

The browser extension and the MCP search page name the address in one constant each (`apps/extension/lib/site.ts`, `apps/mcp/ui/src/site.ts`) and keep the old address, which redirects, until their next release.

## The old address after the switch

The old address answers every path with a 301 to the same path and query on the new address, except `/sw.js`.

`/sw.js` answers 200 with the file `apps/web/public/sw-remove.js` (the new deploy serves it at `/sw-remove.js`), with `Cache-Control: no-cache, no-store, must-revalidate` and a JavaScript content type, never a redirect. Browsers that installed the offline worker (`apps/web/public/sw.js`) look for its update at that path. The new file takes its place, deletes the caches and the offline databases of the old address, unregisters itself and reloads the open pages, which then follow the 301. Keep it for at least 90 days.

## The old newsletter paths

The Substack newsletter lived on `updatenight.com`. Its paths are listed in `apps/web/legacy-newsletter-paths.json`; the new address answers each of them with a 301 to the newsletter host named in that file. A test (`apps/web/src/lib/legacy-newsletter-paths.test.ts`) keeps the app from taking a route, redirect, rewrite or public file under any of them.
