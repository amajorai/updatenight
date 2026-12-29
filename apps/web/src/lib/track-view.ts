import type { OpenedPage } from "./view-path";

/**
 * Where the browser reports an opened page (app/count-open). A plain address
 * and not a server action: the id of an action can change with a release, so
 * a tab left open over one called an action that was gone. It is not under
 * /api, which robots.txt closes to crawlers, so who is counted stays the same.
 */
const COUNT_OPEN_PATH = "/count-open";

async function sendOpened(opened: OpenedPage): Promise<void> {
	await fetch(COUNT_OPEN_PATH, {
		body: JSON.stringify(opened),
		headers: { "Content-Type": "application/json" },
		method: "POST",
	});
}

// One open of a catalog entry.
export async function trackView(kind: string, slug: string): Promise<void> {
	await sendOpened({ kind, slug });
}

// One open of the author's profile from their post.
export async function trackProfileVisit(
	id: string,
	handle: string
): Promise<void> {
	await sendOpened({ handle, id, kind: "post-profile" });
}

// One open of a community post page or a news story page.
export async function trackContentView(
	kind: "post" | "news",
	id: string
): Promise<void> {
	await sendOpened({ id, kind });
}
