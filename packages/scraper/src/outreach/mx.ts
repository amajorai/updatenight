/**
 * Mail-domain checks before queueing (TARGETING section 5): the domain
 * receives mail (MX records, not a null MX) and is not a disposable
 * mailbox service.
 */

import type { MxRecord } from "node:dns";
import { resolveMx } from "node:dns/promises";

/** Disposable and throwaway mailbox services. */
const DISPOSABLE_DOMAINS = new Set([
	"10minutemail.com",
	"10minutemail.net",
	"20minutemail.com",
	"33mail.com",
	"anonaddy.com",
	"anonaddy.me",
	"burnermail.io",
	"discard.email",
	"dispostable.com",
	"dropmail.me",
	"duck.com",
	"emailondeck.com",
	"fakeinbox.com",
	"getairmail.com",
	"getnada.com",
	"guerrillamail.biz",
	"guerrillamail.com",
	"guerrillamail.de",
	"guerrillamail.net",
	"guerrillamail.org",
	"guerrillamailblock.com",
	"harakirimail.com",
	"inboxbear.com",
	"inboxkitten.com",
	"jetable.org",
	"mailcatch.com",
	"maildrop.cc",
	"mailinator.com",
	"mailinator.net",
	"mailnesia.com",
	"mailpoof.com",
	"mailsac.com",
	"mintemail.com",
	"mohmal.com",
	"moakt.com",
	"mytemp.email",
	"nada.email",
	"sharklasers.com",
	"simplelogin.com",
	"simplelogin.io",
	"spamgourmet.com",
	"temp-mail.io",
	"temp-mail.org",
	"tempail.com",
	"tempmail.com",
	"tempmail.dev",
	"tempmailo.com",
	"tempr.email",
	"throwawaymail.com",
	"trashmail.com",
	"trashmail.de",
	"trashmail.net",
	"yopmail.com",
	"yopmail.fr",
	"yopmail.net",
]);

/** True for throwaway mailbox services. */
export function isDisposableDomain(domain: string): boolean {
	return DISPOSABLE_DOMAINS.has(domain.toLowerCase());
}

export type MxResolver = (domain: string) => Promise<MxRecord[]>;

export type MxResult = "error" | "no-mx" | "ok";

const NO_DATA_CODES = new Set(["ENODATA", "ENOTFOUND"]);

/**
 * Whether the mail domain has a usable MX record. A null MX (RFC 7505,
 * exchange "" or ".") means it takes no mail. "error" is a lookup that
 * failed for another reason, such as a name server that is down; the caller
 * treats it as not passed for now.
 */
export async function checkMx(
	domain: string,
	resolver: MxResolver = resolveMx
): Promise<MxResult> {
	try {
		const records = await resolver(domain);
		const usable = records.filter(
			(record) => record.exchange !== "" && record.exchange !== "."
		);
		return usable.length > 0 ? "ok" : "no-mx";
	} catch (error) {
		const code = (error as { code?: unknown }).code;
		return typeof code === "string" && NO_DATA_CODES.has(code)
			? "no-mx"
			: "error";
	}
}
