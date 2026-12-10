import { serverSiteUrl } from "@updatenight/env/site";
import { entrySitemapPath } from "../routes/seo.ts";
import { indexNowKey, pingIndexNow } from "./indexnow.ts";

/**
 * Publish hooks for IndexNow. Each returns at once while IndexNow is off
 * (no database read, no request), so the admin routes can call them always.
 * Callers do not await them: a slow or failing ping never delays a publish.
 */

interface PublishedEntryDoc {
	componentLibrarySlug?: string;
	componentSlug?: string;
	kind: string;
	slug: string;
}

/** Ping the pages of entries that were just published or changed. */
export async function notifyEntriesPublished(
	ids: readonly string[]
): Promise<void> {
	if (!indexNowKey() || ids.length === 0) {
		return;
	}
	try {
		const { Entry } = await import("@updatenight/db");
		const entries = await Entry.find({
			_id: { $in: ids },
			status: "published",
		})
			.select("kind slug componentLibrarySlug componentSlug")
			.lean<PublishedEntryDoc[]>();
		const base = serverSiteUrl();
		const urls = entries.flatMap((entry) => {
			const item = entrySitemapPath(entry);
			return item ? [`${base}${item.path}`] : [];
		});
		await pingIndexNow(urls, { siteUrl: base });
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		console.error(`[indexnow] entry ping failed: ${message}`);
	}
}

/** News items have no page of their own, so the news page is pinged. */
export async function notifyNewsPublished(): Promise<void> {
	if (!indexNowKey()) {
		return;
	}
	const base = serverSiteUrl();
	await pingIndexNow([`${base}/news`], { siteUrl: base });
}
