// The Cache-Control of the two answers the site's code owns that say which
// build is deployed: the service worker (app/sw.js/route.ts) and the build
// check (app/version.json/route.ts). Pages and the site's other files get
// theirs at the edge (infra/dokploy/README.md, "Caching").

/**
 * Asked again on every use, never kept by Cloudflare: a browser that kept an
 * older copy would stay on the build before a deploy.
 */
export const NO_CACHE = "private, no-cache";
