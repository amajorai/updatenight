import type { Metadata } from "next";
import { Suspense } from "react";
import { parseCampaignSlug } from "@/src/lib/deals";
import { NO_INDEX } from "@/src/lib/site";
import { DealSubmitForm } from "./deal-submit-form";
import { MemberProposal } from "./member-proposal";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// Never indexed. The address of a merchant's form holds the token of its
// signed link, so that address is not passed on to other sites.
export async function generateMetadata({
	searchParams,
}: {
	searchParams: SearchParams;
}): Promise<Metadata> {
	const { token } = await searchParams;
	return {
		title: "List your deal",
		robots: NO_INDEX,
		...(token ? { referrer: "no-referrer" as const } : {}),
	};
}

/**
 * /deals/submit: the merchant's own form behind the link of an invite, and
 * without a link the form for signed-in members.
 */
export default async function DealSubmitPage({
	searchParams,
}: {
	searchParams: SearchParams;
}) {
	const { campaign, paid, token } = await searchParams;
	if (token || paid) {
		return (
			<Suspense>
				<DealSubmitForm />
			</Suspense>
		);
	}
	return (
		<MemberProposal
			campaign={
				typeof campaign === "string" ? parseCampaignSlug(campaign) : undefined
			}
		/>
	);
}
