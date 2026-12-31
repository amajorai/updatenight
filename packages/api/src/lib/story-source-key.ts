import { canonicalizeUrl } from "@updatenight/types/canonical-url";

/**
 * One story per source page: `sourceKey` is the source address in its main
 * form, and the scraper and the admin form both look it up before they make
 * a story. An edit that changes the address has to change the key with it.
 */

interface StoredStory {
	_id: unknown;
	status: string;
	title: string;
}

/** The key a story with this source address is stored under. */
export function sourceKeyOf(sourceUrl: string): string {
	return canonicalizeUrl(sourceUrl) ?? sourceUrl;
}

/** The answer for a link that a story already has, or null when it is free. */
export async function linkTaken(sourceKey: string, exceptId?: string) {
	const { News } = await import("@updatenight/db");
	const same = await News.findOne({
		sourceKey,
		...(exceptId ? { _id: { $ne: exceptId } } : {}),
	})
		.select("_id title status")
		.lean<StoredStory | null>();
	return same
		? {
				error: `This link is already a story: "${same.title}".`,
				story: { id: String(same._id), status: same.status },
			}
		: null;
}

/**
 * The key an edit has to write, or undefined when the edit keeps the address:
 * a story stored before the keys, or a repeat of another one, can then still
 * have its other fields edited.
 */
export async function keyOfMovedStory(
	id: string,
	sourceUrl: string | undefined
): Promise<string | undefined> {
	if (sourceUrl === undefined) {
		return;
	}
	const { News } = await import("@updatenight/db");
	const stored = await News.findById(id)
		.select("sourceUrl")
		.lean<{ sourceUrl?: string } | null>();
	return stored && stored.sourceUrl !== sourceUrl
		? sourceKeyOf(sourceUrl)
		: undefined;
}
