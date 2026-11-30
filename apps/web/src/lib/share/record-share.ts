"use server";

import { headers } from "next/headers";
import { serverFetch } from "@/src/lib/server-api";
import { isShareEvent, type ShareEvent } from "./events";

/**
 * Counts one share on the API. Fire and forget: a failed or limited count
 * never shows to the visitor. Only the kind, the slug and the network go out;
 * the visitor's address is forwarded for the rate limit alone, as the view
 * tracker does, and the API keeps it only as a short lived hash.
 */
export async function recordShare(event: ShareEvent): Promise<void> {
	if (!isShareEvent(event)) {
		return;
	}
	const h = await headers();
	const clientIp = h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "";
	await serverFetch("/api/share-events", {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(clientIp ? { "x-forwarded-for": clientIp } : {}),
		},
		body: JSON.stringify({
			kind: event.kind,
			slug: event.slug,
			network: event.network,
		}),
	}).catch(() => {
		// non-fatal, a share works whether or not it is counted
	});
}
