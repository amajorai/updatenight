import { referralLink } from "@updatenight/types/referral";
import { EmptyState } from "@updatenight/ui/components/empty";
import type { Metadata } from "next";

import { PageShell } from "@/src/components/page-shell";
import { ReferralDashboard } from "@/src/components/referral/referral-dashboard";
import type { ReferralSummary } from "@/src/lib/referral/program";
import { serverFetch } from "@/src/lib/server-api";
import { SITE_URL } from "@/src/lib/site";

// Private page: the account layout sends a signed-out visitor to sign in,
// then back to /account,
// and marks everything under /account as noindex.
export const metadata: Metadata = {
	title: "Invite friends",
};

export default async function AccountReferralsPage() {
	let summary: ReferralSummary | null = null;
	try {
		summary = await serverFetch<ReferralSummary>("/api/referrals/me");
	} catch {
		summary = null;
	}
	if (!summary) {
		return (
			<PageShell>
				<EmptyState
					description="Your invite link could not be loaded. Reload the page in a moment."
					title="Invite friends"
				/>
			</PageShell>
		);
	}
	return (
		<ReferralDashboard
			link={referralLink(SITE_URL, summary.code)}
			summary={summary}
		/>
	);
}
