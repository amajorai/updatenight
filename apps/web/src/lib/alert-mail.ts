import {
	type AlertEmailLink,
	isEmailAlertType,
} from "@updatenight/types/alerts";
import { isRecord } from "./is-record";
import { failureOf, type NewsletterResult } from "./newsletter";

/**
 * The browser client of the unsubscribe link in the follow and reply mails
 * (/api/alerts/email/unsubscribe). It works signed out: the token in the link
 * is the only key, so a call goes straight to the API host, without cookies
 * and without a referrer, like the token calls of the newsletter.
 */

const REQUEST_TIMEOUT_MS = 15_000;

/** What the link is about, or null when the answer is not in its shape. */
export function readAlertEmailLink(value: unknown): AlertEmailLink | null {
	if (
		!(
			isRecord(value) &&
			isEmailAlertType(value.type) &&
			typeof value.unsubscribed === "boolean"
		)
	) {
		return null;
	}
	return { type: value.type, unsubscribed: value.unsubscribed };
}

async function request(
	query: string,
	init: RequestInit
): Promise<NewsletterResult<AlertEmailLink>> {
	const base = process.env.NEXT_PUBLIC_SERVER_URL ?? "";
	try {
		const response = await fetch(
			`${base}/api/alerts/email/unsubscribe${query}`,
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
		const data = readAlertEmailLink(await response.json());
		return data ? { data, ok: true } : { ok: false, reason: "error" };
	} catch {
		return { ok: false, reason: "unavailable" };
	}
}

/** Which mails a link turns off, and whether they are off. Changes nothing. */
export function getAlertEmailLink(
	token: string
): Promise<NewsletterResult<AlertEmailLink>> {
	return request(`?token=${encodeURIComponent(token)}`, {});
}

/** Turns the mails of this link off. */
export function turnOffAlertEmail(
	token: string
): Promise<NewsletterResult<AlertEmailLink>> {
	return request("", {
		body: JSON.stringify({ token }),
		headers: { "Content-Type": "application/json" },
		method: "POST",
	});
}
