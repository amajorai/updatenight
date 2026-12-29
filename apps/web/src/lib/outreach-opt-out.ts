import { isRecord } from "./is-record";
import { failureOf, type NewsletterResult } from "./newsletter";

/**
 * The browser client of the opt-out link in the outreach mails
 * (/api/outreach/opt-out/unsubscribe). It works signed out: the token in the
 * link is the only key, so a call goes straight to the API host, without
 * cookies and without a referrer, like the token calls of the newsletter.
 */

const REQUEST_TIMEOUT_MS = 15_000;

export interface OutreachOptOutState {
	unsubscribed: boolean;
}

async function request(
	query: string,
	init: RequestInit
): Promise<NewsletterResult<OutreachOptOutState>> {
	const base = process.env.NEXT_PUBLIC_SERVER_URL ?? "";
	try {
		const response = await fetch(
			`${base}/api/outreach/opt-out/unsubscribe${query}`,
			{
				cache: "no-store",
				credentials: "omit",
				referrerPolicy: "no-referrer",
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
				...init,
			}
		);
		if (!response.ok) {
			return { ok: false, reason: await failureOf(response) };
		}
		const body: unknown = await response.json();
		return isRecord(body) && typeof body.unsubscribed === "boolean"
			? { data: { unsubscribed: body.unsubscribed }, ok: true }
			: { ok: false, reason: "error" };
	} catch {
		return { ok: false, reason: "unavailable" };
	}
}

/** Whether the mails of this link are stopped already. Changes nothing. */
export function getOutreachOptOut(
	token: string
): Promise<NewsletterResult<OutreachOptOutState>> {
	return request(`?token=${encodeURIComponent(token)}`, {});
}

/** Stops the mails to the address this link was sent to. */
export function stopOutreachMail(
	token: string
): Promise<NewsletterResult<OutreachOptOutState>> {
	return request("", {
		body: JSON.stringify({ token }),
		headers: { "Content-Type": "application/json" },
		method: "POST",
	});
}
