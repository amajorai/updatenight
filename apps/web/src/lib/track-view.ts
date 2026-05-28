"use server";

import { serverFetch } from "@/src/lib/server-api";

export async function trackView(kind: string, slug: string): Promise<void> {
	await serverFetch(
		`/api/entries/${encodeURIComponent(kind)}/${encodeURIComponent(slug)}/view`,
		{
			method: "POST",
		}
	).catch(() => {
		// non-fatal — ignore view tracking errors
	});
}
