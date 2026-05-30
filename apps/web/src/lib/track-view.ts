"use server";

import { headers } from "next/headers";
import { serverFetch } from "@/src/lib/server-api";

export async function trackView(kind: string, slug: string): Promise<void> {
	// Forward the real client IP so the API dedups unique views per visitor.
	// Without this the API only ever sees this Next server's address and every
	// anonymous view would collapse into a single "unique" viewer.
	const h = await headers();
	const clientIp = h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "";

	await serverFetch(
		`/api/entries/${encodeURIComponent(kind)}/${encodeURIComponent(slug)}/view`,
		{
			method: "POST",
			headers: clientIp ? { "x-forwarded-for": clientIp } : undefined,
		}
	).catch(() => {
		// non-fatal — ignore view tracking errors
	});
}
