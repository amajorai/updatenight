/**
 * The addresses the old Substack newsletter used on updatenight.com. When the
 * app moves to updatenight.com, Infra answers each of them with a 301 to the
 * same path and query on updatenight.substack.com, where the old posts stay.
 *
 * Each entry covers the path itself and every path under it ("/p" covers
 * "/p/some-post" and "/p/some-post/comments"). substack-paths.test.ts checks
 * that the app owns no route, file, redirect or rewrite under any of them, so
 * a redirect rule can never hide an app page.
 *
 * Where each entry was seen (fetched 8 Dec 2026): the brief of the cutover
 * (CUTOVER-READINESS-1208 item 4), the live home and post pages, the live
 * robots.txt and the live sitemap.xml of updatenight.substack.com, which then
 * answered on updatenight.com. Pictures, scripts and styles of those pages
 * come from substackcdn.com, another host, so they need no rule here.
 */

/** Where the old newsletter keeps answering after the move. */
export const SUBSTACK_ORIGIN = "https://updatenight.substack.com";

export interface SubstackPath {
	/** A path prefix, matched by whole segments. */
	path: string;
	/** What Substack serves there and where it was seen. */
	seen: string;
}

export const SUBSTACK_REDIRECT_PATHS: readonly SubstackPath[] = [
	{ path: "/p", seen: "posts and their comments; brief, sitemap, post page" },
	{ path: "/archive", seen: "the post archive; brief, sitemap" },
	{ path: "/about", seen: "the about page; brief, sitemap" },
	{ path: "/podcast", seen: "the podcast page; brief, sitemap" },
	{ path: "/feed", seen: "the RSS feed and its podcast feeds; brief, robots" },
	{ path: "/subscribe", seen: "the subscribe page; brief, robots" },
	{ path: "/s", seen: "sections of the publication; brief" },
	{ path: "/i", seen: "links to a heading of a post; post page" },
	{
		path: "/api/v1",
		seen: "the subscribe form posts to /api/v1/free; home page",
	},
	{ path: "/action", seen: "sign-in and email actions; robots" },
	{ path: "/publish", seen: "the writer's dashboard; robots" },
	{ path: "/sign-in", seen: "Substack sign-in; robots" },
	{ path: "/channel-frame", seen: "an embedded frame; robots" },
	{ path: "/session-attribution-frame", seen: "an embedded frame; robots" },
	{ path: "/visited-surface-frame", seen: "an embedded frame; robots" },
	{ path: "/lovestack", seen: "a Substack page; robots" },
	{ path: "/inbox", seen: "posts in the Substack inbox; robots" },
	{ path: "/notes", seen: "Substack notes; robots" },
	{ path: "/news_sitemap.xml", seen: "the news sitemap; robots" },
];

/**
 * Substack addresses the app serves itself after the move, so they get no
 * redirect. The test checks the app still owns each one.
 */
export const SUBSTACK_PATHS_KEPT_BY_APP: readonly SubstackPath[] = [
	{
		path: "/account",
		seen: "Substack's reader settings (brief); the app's own account page",
	},
	{
		path: "/embed",
		seen: "Substack's signup embed (robots); the app's embed cards",
	},
	{
		path: "/sitemap.xml",
		seen: "Substack's sitemap (robots); the app's sitemap",
	},
	{
		path: "/robots.txt",
		seen: "Substack's robots file; the app's robots file",
	},
];

/** The segments of a path, without empty ones. */
export function pathSegments(path: string): string[] {
	return path.split("/").filter(Boolean);
}

/** The Substack entry a request path falls under, if any. */
export function substackPathFor(path: string): SubstackPath | undefined {
	const segments = pathSegments(path.split("?")[0] ?? "");
	return SUBSTACK_REDIRECT_PATHS.find((entry) =>
		pathSegments(entry.path).every((part, index) => segments[index] === part)
	);
}
