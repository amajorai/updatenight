import { env } from "@updatenight/env/server";
import type { Metadata } from "next";
import { PageHeader } from "@/src/components/page-header";
import { PricingClient } from "@/src/components/pricing-client";
import { SeasonalDealBanner } from "@/src/components/seasonal-deal-banner";
import { getServerSession } from "@/src/lib/auth-server";
import { serverFetch } from "@/src/lib/server-api";

export const metadata: Metadata = {
	title: "Pricing — Update Night",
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
	const projectPackAvailable = Boolean(env.POLAR_PRODUCT_PROJECT_PACK);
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
		<div className="container mx-auto max-w-5xl px-4 py-12">
			<div className="mb-10 text-center">
				<PageHeader
					subtitle="The catalog is always free. Pro unlocks everything else."
					title="Start free. Upgrade when it clicks."
				/>
			</div>
			<SeasonalDealBanner audience="members" />
			<PricingClient
				count={count}
				isAuthenticated={isAuthenticated}
				projectPackAvailable={projectPackAvailable}
				userTier={userTier}
			/>
		</div>
	);
}
