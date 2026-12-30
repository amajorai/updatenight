import type { Tier } from "@updatenight/types";
import { apiBase } from "./api-base";
import { ApiError, problemText } from "./api-error";
import { connectionMessage } from "./offline/online";
import { noteResponse } from "./trace/request-ids";

const CHECKOUT_PATH = "/api/billing/checkout";
const TRY_AGAIN = "Checkout could not start. Please try again.";
const SIGNED_OUT = "You are signed out. Sign in again to choose a plan.";
const HTTP_UNAUTHORIZED = 401;
const HTTP_SERVER_ERROR = 500;

/**
 * Starts the checkout of a plan and returns its address. A refusal is thrown
 * as an ApiError that holds the server's answer, for checkoutProblem.
 */
export async function createTierCheckout(
	tier: Tier,
	period: "monthly" | "yearly",
	fetcher: typeof fetch = fetch
): Promise<string> {
	const res = await fetcher(`${apiBase()}${CHECKOUT_PATH}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		credentials: "include",
		body: JSON.stringify({ period, tier }),
	});
	const requestId = noteResponse(res);
	const body = (await res.json().catch(() => null)) as {
		url?: unknown;
	} | null;
	if (!res.ok) {
		throw new ApiError(res.status, CHECKOUT_PATH, body, requestId);
	}
	if (typeof body?.url !== "string" || !body.url) {
		throw new Error("Checkout response did not include a URL.");
	}
	return body.url;
}

/** The short code the server gives for a refusal that will not pass. */
function refusalReason(error: unknown): string | null {
	if (!(error instanceof ApiError)) {
		return null;
	}
	const reason = (error.body as { reason?: unknown } | null)?.reason;
	return typeof reason === "string" && reason ? reason : null;
}

/** True when the last founding Lifetime spot was sold in the meantime. */
export function isSoldOut(error: unknown): boolean {
	return refusalReason(error) === "sold_out";
}

/**
 * What to tell the buyer. A refusal is said in the server's own words; only a
 * failure that can pass (no connection, a server or Polar error) asks to try
 * again.
 */
export function checkoutProblem(error: unknown): string {
	const fallback = connectionMessage(TRY_AGAIN);
	if (error instanceof ApiError) {
		if (error.status === HTTP_UNAUTHORIZED) {
			return SIGNED_OUT;
		}
		if (error.status >= HTTP_SERVER_ERROR && !refusalReason(error)) {
			return fallback;
		}
	}
	return problemText(error, fallback);
}
