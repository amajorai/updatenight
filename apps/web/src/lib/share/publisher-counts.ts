"use server";

import { serverFetch } from "@/src/lib/server-api";

export interface PublisherShareCounts {
	entries: { kind: string; name: string; slug: string; total: number }[];
	publisher: number;
	total: number;
}

const SLUG_PATTERN = /^[a-z0-9][a-z0-9._-]{0,199}$/i;

/**
 * Share counts of a publisher and its entries, for members of its
 * organization. The API checks the membership with the visitor's session;
 * anybody else gets null.
 */
export async function fetchPublisherShareCounts(
	slug: string
): Promise<PublisherShareCounts | null> {
	if (!SLUG_PATTERN.test(slug)) {
		return null;
	}
	try {
		return await serverFetch<PublisherShareCounts>(
			`/api/share-counts/publisher/${encodeURIComponent(slug)}`
		);
	} catch {
		return null;
	}
}
