import {
	docsContentRoute,
	docsImageRoute,
	docsLlmsFullRoute,
	docsLlmsRoute,
	docsMcpRoute,
	docsRoute,
	docsSearchRoute,
	legacyDocsHost,
} from "./shared";

/** One redirect of next.config.ts, as Next.js takes it. */
export interface HostRedirect {
	destination: string;
	has: { type: "host"; value: string }[];
	permanent: true;
	source: string;
}

/**
 * The docs were their own site at docs.updatenight.com and are now pages of
 * the app (/docs). A request that still reaches the app under the old name
 * moves to the same page on the app, for good (308). The old site's own
 * addresses move to their new names, and any other address goes to /docs.
 * These run in next.config.ts, before the app's own redirects (/mcp there is
 * the directory), and in this order: the first match wins.
 */
export function legacyDocsRedirects(appUrl: string): HostRedirect[] {
	const has = [{ type: "host" as const, value: legacyDocsHost }];
	const to = (destination: string, source: string): HostRedirect => ({
		destination: `${appUrl}${destination}`,
		has,
		permanent: true,
		source,
	});
	return [
		to(docsMcpRoute, "/mcp"),
		to(docsSearchRoute, "/api/search"),
		to(docsLlmsRoute, "/llms.txt"),
		to(docsLlmsFullRoute, "/llms-full.txt"),
		to(docsRoute, docsRoute),
		to(`${docsRoute}/:path*`, `${docsRoute}/:path*`),
		to(`${docsContentRoute}/:path*`, `${docsContentRoute}/:path*`),
		to(`${docsImageRoute}/:path*`, `${docsImageRoute}/:path*`),
		to("/.well-known/security.txt", "/.well-known/security.txt"),
		to("/security.txt", "/security.txt"),
		to(docsRoute, "/:path*"),
	];
}
