# Moving the site address

The public address of the web app is one setting per runtime. Unset, each one means `https://app.updatenight.com` (`DEFAULT_SITE_URL` in `packages/env/src/site.ts`), so nothing changes until a setting is given. The API stays on `api.updatenight.com` (`BETTER_AUTH_URL`, `NEXT_PUBLIC_SERVER_URL`).

## Settings that carry the web address

| Setting | Runtime | When it is read |
|---------|---------|-----------------|
| `NEXT_PUBLIC_SITE_URL` | Web (`apps/web/Dockerfile` build argument): canonical URLs, og:url, the sitemap, the Plausible domain, and the docs pages (`/docs`) | Build time, so a new address needs a new image |
| `SITE_URL` | Server: sitemap, robots, news feed, IndexNow, links in mails | Run time, on every use |
| `DEALS_PUBLIC_SITE_URL` | Deal invite links of the operator command `bun run bulk deal-invites` | Run time; unset falls back to `SITE_URL` |
| `NEWSLETTER_PUBLIC_SITE_URL` | Server: every link in newsletter mails (issue pages, confirm, unsubscribe) and where a broken newsletter link lands (`packages/scraper/src/newsletter/config.ts`) | Run time; unset falls back to `SITE_URL`, so leave it unset to follow the move |
| `OUTREACH_PUBLIC_SITE_URL` | Server: links in outreach mails (`packages/scraper/src/outreach/config.ts`) | Run time; unset means `https://updatenight.com` already, so it needs no change at the switch |
| `LEGACY_WEB_ORIGIN_UNTIL` | Server: the time (ISO 8601 with a zone, such as `2026-12-20T12:30:00Z`) until which the auth server still trusts the old address `https://app.updatenight.com` for callback links in mails sent before the move (Security condition C1, `packages/config/src/security.ts`). It names a time, never a host; more than 8 days ahead is refused | Run time; set at the switch to switch time + 7 days, unset after those 7 days |
| `CORS_ORIGIN` | Server: the allowed browser origin, the device sign-in page, the return address of deal and sponsorship checkouts | Run time |
| `POLAR_SUCCESS_URL` | Server: the page Polar returns to after a checkout | Run time |
| `VITE_SITE_URL`, `EXPO_PUBLIC_SITE_URL` | web-tanstack and the phone app | Build time |

The browser extension and the MCP search page name the address in one constant each (`apps/extension/lib/site.ts`, `apps/mcp/ui/src/site.ts`) and keep the old address, which redirects, until their next release.

## The old address after the switch

The old address answers every path with a 301 to the same path and query on the new address, except `/sw.js`.

`/sw.js` answers 200 with the file `apps/web/public/sw-remove.js` (the new deploy serves it at `/sw-remove.js`), with `Cache-Control: no-cache, no-store, must-revalidate` and a JavaScript content type, never a redirect. Browsers that installed the offline worker (`apps/web/public/sw.js`) look for its update at that path. The new file takes its place, deletes the caches and the offline databases of the old address, unregisters itself and reloads the open pages, which then follow the 301. Keep it for at least 90 days.

## The old newsletter paths

The Substack newsletter lived on `updatenight.com`. Its paths are listed in `apps/web/legacy-newsletter-paths.json`; the new address answers each of them with a 301 to the newsletter host named in that file. A test (`apps/web/src/lib/legacy-newsletter-paths.test.ts`) keeps the app from taking a route, redirect, rewrite or public file under any of them. The file also names the old paths that get a page here once the newsletter is sent from this site (`ourPages`), and the known posts that have none (`postsWithoutPage`).
