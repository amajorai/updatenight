/**
 * The daily blocklist check of the sending domain on the Spamhaus Domain
 * Block List (DBL). An answer in 127.0.1.0/24 is a listing. An answer in
 * 127.255.255.0/24 is Spamhaus refusing the query (for example through a
 * public resolver), which is "unknown", never a hit and never a pass.
 * Infra can also record a hit from another list through the admin route.
 */
import { resolve4 } from "node:dns/promises";

export type BlocklistResult = "listed" | "not-listed" | "unknown";

export type ARecordResolver = (name: string) => Promise<string[]>;

const LISTED_PREFIX = "127.0.1.";
const NOT_FOUND_CODES = new Set(["ENODATA", "ENOTFOUND"]);

export async function checkSpamhausDbl(
	domain: string,
	resolver: ARecordResolver = resolve4
): Promise<BlocklistResult> {
	try {
		const answers = await resolver(`${domain}.dbl.spamhaus.org`);
		if (answers.some((answer) => answer.startsWith(LISTED_PREFIX))) {
			return "listed";
		}
		// A refused query (127.255.255.x) or an unexpected answer: unknown.
		return "unknown";
	} catch (error) {
		const code = (error as { code?: unknown }).code;
		return typeof code === "string" && NOT_FOUND_CODES.has(code)
			? "not-listed"
			: "unknown";
	}
}
