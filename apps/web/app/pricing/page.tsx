import type { Metadata } from "next";
import { PageHeader } from "@/src/components/page-header";
import { PricingClient } from "@/src/components/pricing-client";
import { getServerSession } from "@/src/lib/auth-server";

export const metadata: Metadata = {
	title: "Pricing — Update Night",
	description:
		"The catalog is always free. Pro unlocks unlimited semantic search, personal library, and more from $0.27/day.",
};

async function fetchPricingData() {
	try {
		const [{ connectMongo, Subscription }, session] = await Promise.all([
			import("@updatenight/db"),
			getServerSession(),
		]);
		await connectMongo();
		const [lifetimeCount, userSub] = await Promise.all([
			Subscription.countDocuments({ tier: "lifetime", status: "active" }),
			session
				? Subscription.findOne({
						userId: session.user.id,
						status: "active",
					}).lean()
				: null,
		]);
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean
		const sub = userSub as any;
		return {
			count: lifetimeCount,
			userTier: (sub?.tier ?? null) as
				| "free"
				| "pro"
				| "studio"
				| "lifetime"
				| null,
		};
	} catch {
		return { count: 0, userTier: null };
	}
}

export default async function PricingPage() {
	const { count, userTier } = await fetchPricingData();

	return (
		<div className="container mx-auto max-w-5xl px-4 py-12">
			<div className="mb-10 text-center">
				<PageHeader
					subtitle="The catalog is always free. Pro unlocks everything else."
					title="Start free. Upgrade when it clicks."
				/>
			</div>
			<PricingClient count={count} userTier={userTier} />
		</div>
	);
}
