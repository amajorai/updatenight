import { OG_LOGO_HOSTS } from "./og-logo";

// Facts on an entry's share image. Only what the data really says: a card
// shows nothing rather than a guess.
const PRICING_FACTS: Record<string, string> = {
	free: "Free",
	freemium: "Free plan",
	paid: "Paid",
	"open-source": "Open source",
};

export function entryFacts(entry: { pricing?: string }): string[] {
	const pricing = entry.pricing ? PRICING_FACTS[entry.pricing] : undefined;
	return pricing ? [pricing] : [];
}

/**
 * Hosts an entry logo may be fetched from for a share image: the design's
 * GitHub hosts plus the app's own image storage (R2_PUBLIC_URL) when set.
 */
export function ogLogoHosts(
	publicImageUrl: string | undefined = process.env.R2_PUBLIC_URL
): string[] {
	const hosts = [...OG_LOGO_HOSTS];
	if (publicImageUrl && URL.canParse(publicImageUrl)) {
		const { hostname, protocol } = new URL(publicImageUrl);
		if (protocol === "https:" && !hosts.includes(hostname)) {
			hosts.push(hostname);
		}
	}
	return hosts;
}
