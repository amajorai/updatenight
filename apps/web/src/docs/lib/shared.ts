export const appName = "Update Night";
/**
 * The address of the web app the docs name, as the pages are written. The
 * pages link to it; at build time remarkAppUrl (src/lib/remark-app-url.ts)
 * rewrites it to appUrl when that differs.
 */
export const defaultAppUrl = "https://app.updatenight.com";
/**
 * The main web app, which publishes these docs, without a trailing slash.
 * NEXT_PUBLIC_SITE_URL (a build argument of the Dockerfile) sets it, as it
 * does for the web app itself. defaultAppUrl and this rule copy
 * DEFAULT_SITE_URL and siteUrlFrom of packages/env/src/site.ts because
 * fumadocs-mdx compiles source.config.ts, which loads this file through
 * remark-app-url.ts, with esbuild packages "external", so a workspace import
 * would stay a bare import of a raw .ts file at build time.
 */
export const appUrl = (
	process.env.NEXT_PUBLIC_SITE_URL?.trim() || defaultAppUrl
).replace(/\/+$/, "");
/**
 * The public docs address, without a trailing slash: the docs are pages of
 * the web app (/docs), so it is the app's own address. Absolute page
 * metadata (Open Graph images) and JSON-LD resolve against it.
 */
export const docsSiteUrl = appUrl;
export const docsRoute = "/docs";
export const docsImageRoute = "/og/docs";
export const docsContentRoute = "/llms.mdx/docs";
/** The docs search (app/api/docs/search). /api/search is the app's own. */
export const docsSearchRoute = "/api/docs/search";
/** The docs MCP server (app/api/docs/mcp). /mcp is the app's directory. */
export const docsMcpRoute = "/api/docs/mcp";
/** The docs' llms.txt files. /llms.txt is the app's own. */
export const docsLlmsRoute = "/docs/llms.txt";
export const docsLlmsFullRoute = "/docs/llms-full.txt";
/** The old docs host, which now sends every address to the app. */
export const legacyDocsHost = "docs.updatenight.com";

export const gitConfig = {
	user: "updatenighthq",
	repo: "updatenight",
	branch: "master",
};
