import type { Metadata } from "next";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { PricingClient } from "@/src/components/pricing-client";
import { SeasonalDealBanner } from "@/src/components/seasonal-deal-banner";
import { getServerSession } from "@/src/lib/auth-server";
import { isProjectPackAvailable } from "@/src/lib/pricing-offers";
import { serverFetch } from "@/src/lib/server-api";

export const metadata: Metadata = {
	title: "Pricing",
	description:
		"The catalog is always free. Pro unlocks unlimited semantic search, personal library, and more from $0.27/day.",
};

interface ApiSubscription {
	status?: string;
	tier?: string;
}

interface LifetimeAvailability {
	count: number;
}

async function fetchPricingData() {
	const projectPackAvailable = isProjectPackAvailable();
	let isAuthenticated = false;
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
		isAuthenticated = Boolean(session);
		if (!session) {
			return { count, isAuthenticated, projectPackAvailable, userTier: null };
		}
		const sub = await serverFetch<ApiSubscription>("/api/billing/subscription");
		const userTier =
			sub?.status === "active" && sub?.tier
				? (sub.tier as "free" | "pro" | "studio" | "lifetime" | null)
				: null;
		return { count, isAuthenticated, projectPackAvailable, userTier };
	} catch {
		return { count, isAuthenticated, projectPackAvailable, userTier: null };
	}
}

export default async function PricingPage() {
	const { count, isAuthenticated, projectPackAvailable, userTier } =
		await fetchPricingData();

	return (
		<PageShell>
			<PageHeader
				align="center"
				className="mb-10 pt-4 sm:mb-14 sm:pt-10"
				eyebrow="Pricing"
				subtitle="The catalog is always free. Pro unlocks everything else."
				title={
					<>
						Start free.{" "}
						<em className="text-foreground/55 italic">
							Upgrade when it clicks.
						</em>
					</>
				}
			/>
			<SeasonalDealBanner audience="members" />
			<PricingClient
				count={count}
				isAuthenticated={isAuthenticated}
				projectPackAvailable={projectPackAvailable}
				userTier={userTier}
			/>
		</PageShell>
	);
}
