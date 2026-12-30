/** Short "how long ago" words for a date, as the web feed shows them. */
export function timeAgo(iso: string, now: number = Date.now()): string {
	const then = new Date(iso).getTime();
	if (Number.isNaN(then)) {
		return "";
	}
	const minutes = Math.floor((now - then) / 60_000);
	if (minutes < 1) {
		return "now";
	}
	if (minutes < 60) {
		return `${minutes}m ago`;
	}
	const hours = Math.floor(minutes / 60);
	if (hours < 24) {
		return `${hours}h ago`;
	}
	const days = Math.floor(hours / 24);
	if (days < 7) {
		return `${days}d ago`;
	}
	const date = new Date(then);
	const sameYear = date.getUTCFullYear() === new Date(now).getUTCFullYear();
	return date.toLocaleDateString("en-US", {
		day: "numeric",
		month: "short",
		...(sameYear ? {} : { year: "numeric" }),
	});
}

/** 1234 -> "1.2K", 552000 -> "552K", as the web shows star counts. */
export function compactNumber(value: number): string {
	if (value < 1000) {
		return String(value);
	}
	if (value < 1_000_000) {
		const k = value / 1000;
		return `${k < 10 ? k.toFixed(1).replace(/\.0$/, "") : Math.floor(k)}K`;
	}
	const m = value / 1_000_000;
	return `${m < 10 ? m.toFixed(1).replace(/\.0$/, "") : Math.floor(m)}M`;
}

const PRICING_LABELS: Record<string, string> = {
	free: "Free",
	freemium: "Freemium",
	paid: "Paid",
	"open-source": "Open source",
	enterprise: "Enterprise",
	"contact-sales": "Contact sales",
};

/** The pricing of an entry in plain words, or null when it has none. */
export function pricingLabel(pricing: string | undefined): string | null {
	if (!pricing) {
		return null;
	}
	return (
		PRICING_LABELS[pricing] ??
		pricing.charAt(0).toUpperCase() + pricing.slice(1).replace(/-/g, " ")
	);
}

const KIND_LABELS: Record<string, string> = {
	tool: "Tool",
	skill: "Skill",
	mcp: "MCP server",
	component: "Component",
};

export function kindLabel(kind: string | undefined): string {
	return (kind && KIND_LABELS[kind]) || "Tool";
}

/** The host of a link without "www.", or the link itself when it is not one. */
export function hostOf(url: string | undefined): string {
	if (!url) {
		return "";
	}
	try {
		return new URL(url).hostname.replace(/^www\./, "");
	} catch {
		return url;
	}
}

/** The first letter of a name for an avatar, "?" for an empty name. */
export function initialOf(name: string | undefined): string {
	const first = name?.trim().charAt(0);
	return first ? first.toUpperCase() : "?";
}

/** "1 reply" / "3 replies", or "Reply" when there are none. */
export function countWords(
	count: number,
	one: string,
	many: string,
	none: string,
): string {
	if (count <= 0) {
		return none;
	}
	return `${compactNumber(count)} ${count === 1 ? one : many}`;
}

/** A saved @mention: a link with its own scheme, as the web app writes it. */
const MENTIONS_RE =
	/\[@((?:\\.|[^\]\\\n]){1,80})\]\(user:\/\/[a-z0-9][a-z0-9_-]{0,38}\)/gi;

/** The words of a post with each saved mention read as `@Name`. */
export function withNames(body: string): string {
	return body.replace(
		MENTIONS_RE,
		(_all, name: string) => `@${name.replace(/\\(.)/g, "$1")}`,
	);
}
