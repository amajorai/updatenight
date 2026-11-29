/** One share target with its finished URL (UTM and ref already added). */
export type { ShareLink } from "@/src/lib/share/links";

export type ReferralStatus = "pending" | "qualified" | "rewarded" | "rejected";

export interface ReferralRow {
	id: string;
	/** ISO date the friend signed up. */
	joinedAt: string;
	/** A masked label made on the server, such as "ma•••". Never a full name or email. */
	label: string;
	/** One short line for this row, such as "Free month added 20 Nov". */
	note?: string;
	status: ReferralStatus;
}

export interface EmbedEntry {
	/** The page on Update Night, with ref and UTM already added. */
	href: string;
	/** Shown in small capitals, such as "MCP server". */
	kindLabel: string;
	logo?: string;
	name: string;
	tagline?: string;
}
