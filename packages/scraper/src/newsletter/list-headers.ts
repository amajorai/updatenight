/**
 * The unsubscribe headers of every email of the list, one-click by RFC 8058:
 * List-Unsubscribe names the web address a mail program posts to, and
 * List-Unsubscribe-Post says that one post is enough. The issue emails, the
 * test emails and the confirmation emails all take their headers from here,
 * and both providers refuse a message whose headers fall short of it, so no
 * email of the list leaves without them.
 *
 * There is no mailto form: the list has no mailbox that reads unsubscribe
 * mail, and a mailto nobody reads would be a promise the list cannot keep.
 */
import { LOCAL_HOSTS } from "./config.ts";

/** The value of List-Unsubscribe-Post that asks for one-click (RFC 8058). */
export const ONE_CLICK_POST = "List-Unsubscribe=One-Click";

const ANGLE_URL_RE = /<([^<>]+)>/g;

/** The two headers of an email, for its signed one-click address. */
export function unsubscribeHeaders(
	oneClickUnsubscribeUrl: string
): Record<string, string> {
	return {
		"List-Unsubscribe": `<${oneClickUnsubscribeUrl}>`,
		"List-Unsubscribe-Post": ONE_CLICK_POST,
	};
}

/**
 * True for an https address, and for plain http on this machine only (the
 * settings refuse http in production, config.ts).
 */
function webAddress(text: string): boolean {
	if (!URL.canParse(text)) {
		return false;
	}
	const url = new URL(text);
	return (
		url.protocol === "https:" ||
		(url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname))
	);
}

/**
 * Why these headers do not give one-click unsubscribe, or null when they
 * do. The words never quote the headers: they hold a reader's token.
 */
export function listHeaderFault(
	headers: Readonly<Record<string, string>>
): string | null {
	const listed = headers["List-Unsubscribe"] ?? "";
	const urls = [...listed.matchAll(ANGLE_URL_RE)].map((match) => match[1]);
	if (!urls.some((url) => url !== undefined && webAddress(url))) {
		return "The message has no web address in List-Unsubscribe";
	}
	if (headers["List-Unsubscribe-Post"] !== ONE_CLICK_POST) {
		return "The message does not ask for one-click unsubscribe";
	}
	return null;
}
