import type { Metadata } from "next";
import { ErrorState } from "@/src/components/error-state";
import { OnboardingFlow } from "@/src/components/onboarding/onboarding-flow";
import { OnwardLink } from "@/src/components/onboarding/onward-link";
import { PageShell } from "@/src/components/page-shell";
import { loadOnboardingPools } from "@/src/lib/onboarding-candidates";
import { suggestHandle } from "@/src/lib/person-page";
import type {
	OnboardingImporter,
	OwnProfileAnswer,
} from "@/src/lib/profile-import";
import { serverFetch } from "@/src/lib/server-api";
import { getSessionIfKnown } from "@/src/lib/session-if-known";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Pick what you love",
	description:
		"Tap the tools, things you build with and news sources you love, and For you follows them.",
};

/**
 * What the profile step starts from, null for a visitor. A profile that does
 * not load also leaves the step out: an import must know what is there, or it
 * would save over it.
 */
async function loadImporter(): Promise<OnboardingImporter | null> {
	const session = await getSessionIfKnown();
	if (!session) {
		return null;
	}
	try {
		const { profile } = await serverFetch<OwnProfileAnswer>(
			"/api/community/profile/self"
		);
		const defaultName = session.user.name || "Builder";
		return {
			defaultHandle: suggestHandle(session.user.username || defaultName),
			defaultName,
			profile,
		};
	} catch {
		return null;
	}
}

export default async function OnboardingPage() {
	const [pools, importer] = await Promise.all([
		loadOnboardingPools(),
		loadImporter(),
	]);
	if (pools.length === 0) {
		return (
			<PageShell width="narrow">
				<ErrorState description="We could not load the tools to pick from. The problem is on our side. Try again in a moment." />
				<OnwardLink />
			</PageShell>
		);
	}
	return <OnboardingFlow importer={importer} pools={pools} />;
}
