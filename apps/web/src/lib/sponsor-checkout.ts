import type { SponsorshipSlot } from "@updatenight/config";
import {
	type SponsorKind,
	sponsorCheckoutBody,
} from "@updatenight/config/sponsor-plans";
import { connectionMessage } from "./offline/online";

/** The API said no. Its message is written for the visitor. */
export class RefusedError extends Error {}

/**
 * What to tell the visitor. The text of any other error, such as "Failed to
 * fetch", is the browser's own, so `fallback` stands in for it.
 */
export function refusedText(error: unknown, fallback: string): string {
	return error instanceof RefusedError
		? error.message
		: connectionMessage(fallback);
}

/** Reads the reason the API gave, or the fallback. */
export async function apiErrorText(
	res: Response,
	fallback: string
): Promise<string> {
	const body = (await res.json().catch(() => null)) as {
		error?: unknown;
		message?: unknown;
	} | null;
	const text = body?.error ?? body?.message;
	return typeof text === "string" && text ? text : fallback;
}

/**
 * Starts the Polar checkout of a placement and returns its address. A
 * placement sold per kind is sent the kind the buyer picked.
 */
export async function requestSponsorCheckout(input: {
	base: string;
	fetcher?: typeof fetch;
	kind?: SponsorKind | null;
	slot: SponsorshipSlot;
}): Promise<string> {
	const fetcher = input.fetcher ?? fetch;
	const res = await fetcher(`${input.base}/api/sponsorships/checkout`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		credentials: "include",
		body: JSON.stringify(sponsorCheckoutBody(input.slot, input.kind)),
	});
	if (!res.ok) {
		throw new RefusedError(
			await apiErrorText(res, "Checkout failed. Please try again.")
		);
	}
	const result = (await res.json()) as { url?: unknown };
	if (typeof result.url !== "string" || !result.url) {
		throw new RefusedError("Checkout failed. Please try again.");
	}
	return result.url;
}
