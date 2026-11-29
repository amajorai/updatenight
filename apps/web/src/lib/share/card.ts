import { isNotFoundError } from "@/src/lib/api-error";
import { publicFetch } from "@/src/lib/public-api";
import type { ListingKind } from "./embed";

/** The public fields of a listing, from GET /api/share-card/:kind/:slug. */
export interface ShareCard {
	kind: ListingKind;
	logo?: string;
	name: string;
	/** Real saves of an entry; not given for publishers. */
	saves?: number;
	slug: string;
	tagline: string;
}

/** How long a card (and so a badge count) may be served before it is fetched again. */
export const SHARE_CARD_REVALIDATE_SECONDS = 3600;

/**
 * Loads a listing's card without the visitor's cookies, so badges and embed
 * cards are the same for everybody and can be cached. Null when the listing
 * does not exist or is not published; other API failures throw.
 */
export async function fetchShareCard(
	kind: ListingKind,
	slug: string
): Promise<ShareCard | null> {
	try {
		return await publicFetch<ShareCard>(
			`/api/share-card/${kind}/${encodeURIComponent(slug)}`,
			{ revalidate: SHARE_CARD_REVALIDATE_SECONDS }
		);
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
}
