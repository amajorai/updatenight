import {
	INSIGHT_SOURCES,
	type InsightSource,
} from "@updatenight/types/account-insights";

/**
 * What the browser reports for the insights of a post's author or a
 * profile's owner: that a page was opened and what kind of place came
 * before it. Never the address of that place.
 */
export type InsightVisit =
	| { handle: string; kind: "link" }
	| { handle: string; kind: "profile"; source: InsightSource }
	| { id: string; kind: "post"; source: InsightSource };

const COUNT_VISIT_PATH = "/count-visit";
const OBJECT_ID = /^[a-f\d]{24}$/i;
const HANDLE = /^[\w-]{1,60}$/;

/** The visit in a POST body, with nothing else in it, or null. */
export function insightVisitOf(value: unknown): InsightVisit | null {
	if (typeof value !== "object" || value === null) {
		return null;
	}
	const { handle, id, kind, source } = value as Record<string, unknown>;
	const named =
		typeof handle === "string" && HANDLE.test(handle) ? handle : null;
	if (kind === "link") {
		return named ? { handle: named, kind } : null;
	}
	const known = INSIGHT_SOURCES.find((name) => name === source);
	if (!known) {
		return null;
	}
	if (kind === "profile") {
		return named ? { handle: named, kind, source: known } : null;
	}
	return kind === "post" && typeof id === "string" && OBJECT_ID.test(id)
		? { id, kind, source: known }
		: null;
}

const FEED_PATHS = ["/", "/following", "/trending"];
const SEARCH_PATHS = ["/directory", "/search"];
const PROFILE_PATHS = ["/people", "/profile"];

const isUnder = (path: string, places: string[]) =>
	places.some((place) => path === place || path.startsWith(`${place}/`));

/**
 * What kind of place a visit came from. `previous` is the address of the
 * page before, when the browser says it.
 */
export function insightSourceOf(
	current: string,
	previous: string | null
): InsightSource {
	const here = new URL(current);
	if (here.searchParams.get("utm_source") === "newsletter") {
		return "newsletter";
	}
	if (!(previous && URL.canParse(previous))) {
		return "other";
	}
	const before = new URL(previous);
	if (before.origin !== here.origin) {
		return "links";
	}
	const { pathname } = before;
	if (FEED_PATHS.includes(pathname)) {
		return "feed";
	}
	if (isUnder(pathname, PROFILE_PATHS)) {
		return "profile";
	}
	if (isUnder(pathname, SEARCH_PATHS)) {
		return "search";
	}
	return isUnder(pathname, ["/newsletter"]) ? "newsletter" : "other";
}

/** The page before this one among the pages of this tab, newest first. */
export function pageBefore(
	current: string,
	earlier: readonly (string | null)[]
): string | null {
	const here = new URL(current).pathname;
	return (
		earlier.find(
			(url) => url && URL.canParse(url) && new URL(url).pathname !== here
		) ?? null
	);
}

interface TabHistory {
	currentEntry: { index: number } | null;
	entries(): { url: string | null }[];
}

function currentSource(): InsightSource {
	const { href } = window.location;
	const { navigation } = window as unknown as { navigation?: TabHistory };
	const index = navigation?.currentEntry?.index ?? 0;
	const earlier = navigation
		? navigation
				.entries()
				.slice(0, Math.max(0, index))
				.map((entry) => entry.url)
				.toReversed()
		: [];
	return insightSourceOf(
		href,
		pageBefore(href, earlier) ?? (document.referrer || null)
	);
}

async function sendVisit(visit: InsightVisit): Promise<void> {
	await fetch(COUNT_VISIT_PATH, {
		body: JSON.stringify(visit),
		headers: { "Content-Type": "application/json" },
		keepalive: true,
		method: "POST",
	});
}

/** One open of a post page. */
export async function trackPostSource(id: string): Promise<void> {
	await sendVisit({ id, kind: "post", source: currentSource() });
}

/** One open of a profile page. */
export async function trackProfileOpen(handle: string): Promise<void> {
	await sendVisit({ handle, kind: "profile", source: currentSource() });
}

/** One click on the website of a profile. */
export async function trackProfileLink(handle: string): Promise<void> {
	await sendVisit({ handle, kind: "link" });
}
