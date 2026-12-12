import type { SponsorshipSlot } from "@updatenight/config";
import {
	type SponsorKind,
	sponsorCheckoutBody,
} from "@updatenight/config/sponsor-plans";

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
		throw new Error(await apiErrorText(res, "Checkout failed"));
	}
	const result = (await res.json()) as { url?: unknown };
	if (typeof result.url !== "string" || !result.url) {
		throw new Error("Checkout failed");
	}
	return result.url;
}
