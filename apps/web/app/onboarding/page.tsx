import type { Metadata } from "next";
import { ErrorState } from "@/src/components/error-state";
import { OnboardingFlow } from "@/src/components/onboarding/onboarding-flow";
import { PageShell } from "@/src/components/page-shell";
import { loadOnboardingPools } from "@/src/lib/onboarding-candidates";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Pick what you love",
	description:
		"Tap the tools, things you build with and news sources you love, and For you follows them.",
};

export default async function OnboardingPage() {
	const pools = await loadOnboardingPools();
	if (pools.length === 0) {
		return (
			<PageShell width="narrow">
				<ErrorState description="We could not load the tools to pick from. The problem is on our side. Try again in a moment." />
			</PageShell>
		);
	}
	return <OnboardingFlow pools={pools} />;
}
