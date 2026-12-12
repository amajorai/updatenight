"use server";

import { headers } from "next/headers";
import { serverFetch } from "@/src/lib/server-api";

async function postView(path: string): Promise<void> {
	// Forward the real client IP so the API dedups unique views per visitor.
	// Without this the API only ever sees this Next server's address and every
	// anonymous view would collapse into a single "unique" viewer.
	const h = await headers();
	const clientIp = h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "";

	await serverFetch(path, {
		method: "POST",
		headers: clientIp ? { "x-forwarded-for": clientIp } : undefined,
	}).catch(() => {
		// non-fatal, ignore view tracking errors
	});
}

export async function trackView(kind: string, slug: string): Promise<void> {
	await postView(
		`/api/entries/${encodeURIComponent(kind)}/${encodeURIComponent(slug)}/view`
	);
}

const OBJECT_ID = /^[a-f\d]{24}$/i;

// One open of a community post page or a news story page.
export async function trackContentView(
	kind: "post" | "news",
	id: string
): Promise<void> {
	if (!OBJECT_ID.test(id)) {
		return;
	}
	await postView(
		kind === "post"
			? `/api/community/posts/${id}/view`
			: `/api/news/${id}/view`
	);
}
