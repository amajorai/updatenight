import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { PricingClient } from "@/src/components/pricing-client";
import { SeasonalDealBanner } from "@/src/components/seasonal-deal-banner";
import { getServerSession } from "@/src/lib/auth-server";
import { pricingMetadata } from "@/src/lib/seo/pages";
import { serverFetch } from "@/src/lib/server-api";

export const metadata = pricingMetadata;

interface ApiSubscription {
	tier?: string;
}

interface LifetimeAvailability {
	count: number;
}

// Whether Pro includes the private Discord group on this server.
async function hasDiscordGroup(): Promise<boolean> {
	try {
		const on = await serverFetch<{ proDiscord?: boolean }>("/api/capabilities");
		return on.proDiscord === true;
	} catch {
		return false;
	}
}

/** The plan the viewer has now, null when it could not be read. */
async function getCurrentTier() {
	try {
		const sub = await serverFetch<ApiSubscription>("/api/billing/subscription");
		return (sub?.tier ?? null) as "free" | "pro" | "studio" | "lifetime" | null;
	} catch {
		return null;
	}
}

async function fetchPricingData() {
	let count: number | null = null;
	try {
		const availability = await serverFetch<LifetimeAvailability>(
			"/api/billing/lifetime"
		);
		if (Number.isSafeInteger(availability.count) && availability.count >= 0) {
			count = availability.count;
		}
	} catch {
		// Hide the limited offer when its live inventory is unavailable.
	}

	const signedIn = Boolean(await getServerSession());
	return {
		count,
		signedIn,
		userTier: signedIn ? await getCurrentTier() : null,
	};
}

export default async function PricingPage() {
	const [{ count, signedIn, userTier }, discordGroup] = await Promise.all([
		fetchPricingData(),
		hasDiscordGroup(),
	]);

	return (
		<PageShell>
			<PageHeader
				align="center"
				className="mb-10 sm:mb-14 sm:pt-4"
				eyebrow="Pricing"
				subtitle="The catalog is always free. Pro unlocks everything else."
				title={
					<>
						Start free.{" "}
						<span className="text-foreground/60">Upgrade when it clicks.</span>
					</>
				}
			/>
			<SeasonalDealBanner audience="members" />
			<PricingClient
				count={count}
				discordGroup={discordGroup}
				signedIn={signedIn}
				userTier={userTier}
			/>
		</PageShell>
	);
}
