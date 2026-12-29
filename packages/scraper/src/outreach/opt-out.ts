/**
 * The way out that every outreach email carries: one-click by RFC 8058, and
 * a mail to the sender as the second way. The link holds a signed token with
 * the id of the target, never an address. Without a key or a public https
 * address there is no such link, and then nothing is sent (run-send.ts,
 * inbox-reply.ts). The link is answered by the API
 * (packages/api/src/routes/outreach-opt-out.ts).
 */
import { signOutreachToken } from "@updatenight/db/newsletter-tokens";
import { ONE_CLICK_POST } from "../newsletter/list-headers.ts";
import type { OutreachRuntimeConfig } from "./config.ts";

export const OPT_OUT_MISSING_REASON =
	"the opt-out link has no key or no https address";

/** The unsubscribe headers of an email to one target. Throws without a key. */
export function optOutHeaders(
	config: Pick<OutreachRuntimeConfig, "optOut" | "sender">,
	targetId: string
): Record<string, string> {
	const { optOut, sender } = config;
	if (!optOut) {
		throw new Error(OPT_OUT_MISSING_REASON);
	}
	const token = signOutreachToken(optOut.keys, { targetId });
	const link = `${optOut.publicApiUrl}/api/outreach/opt-out/u/${token}`;
	return {
		"List-Unsubscribe": `<${link}>, <mailto:${sender.address}?subject=no%20thanks>`,
		"List-Unsubscribe-Post": ONE_CLICK_POST,
	};
}
