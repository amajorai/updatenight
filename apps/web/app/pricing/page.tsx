import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { PricingClient } from "@/src/components/pricing-client";
import { SeasonalDealBanner } from "@/src/components/seasonal-deal-banner";
import { getServerSession } from "@/src/lib/auth-server";
import { pricingMetadata } from "@/src/lib/seo/pages";
import { serverFetch } from "@/src/lib/server-api";

export const metadata = pricingMetadata;

interface ApiSubscription {
	status?: string;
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

	try {
		const session = await getServerSession();
		if (!session) {
			return { count, userTier: null };
		}
		const sub = await serverFetch<ApiSubscription>("/api/billing/subscription");
		const userTier =
			sub?.status === "active" && sub?.tier
				? (sub.tier as "free" | "pro" | "studio" | "lifetime" | null)
				: null;
		return { count, userTier };
	} catch {
		return { count, userTier: null };
	}
}

export default async function PricingPage() {
	const [{ count, userTier }, discordGroup] = await Promise.all([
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
				userTier={userTier}
			/>
		</PageShell>
	);
}
