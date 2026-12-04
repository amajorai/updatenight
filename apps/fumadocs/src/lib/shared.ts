export const appName = "Update Night";
/** The main web app, which publishes these docs. */
export const appUrl = "https://updatenight.com";
/**
 * The public docs address, without a trailing slash. Absolute page metadata
 * (Open Graph images) and JSON-LD resolve against it; without it Next falls
 * back to http://localhost:3000. NEXT_PUBLIC_DOCS_URL overrides it for a
 * staging host.
 */
export const docsSiteUrl = (
  process.env.NEXT_PUBLIC_DOCS_URL?.trim() || "https://docs.updatenight.com"
).replace(/\/+$/, "");
export const docsRoute = "/docs";
export const docsImageRoute = "/og/docs";
export const docsContentRoute = "/llms.mdx/docs";

export const gitConfig = {
  user: "amajorai",
  repo: "updatenight",
  branch: "master",
};
