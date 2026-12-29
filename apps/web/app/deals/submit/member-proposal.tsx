import { EmptyState } from "@updatenight/ui/components/empty";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { CalendarClock, LogIn } from "lucide-react";
import Link from "next/link";
import { loginHref } from "@/src/components/community/thread/thread-model";
import { DealsCalendar } from "@/src/components/deals/deals-calendar";
import { ErrorState } from "@/src/components/error-state";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { getServerSession } from "@/src/lib/auth-server";
import {
	type OwnProposal,
	PROPOSAL_STATE_LABELS,
	submitHref,
} from "@/src/lib/deal-proposal";
import { fetchDealProposals, fetchDealsCalendar } from "@/src/lib/deals-api";
import { DealProposalForm } from "./deal-proposal-form";

const ACTION =
	"inline-flex h-10 items-center rounded-full bg-foreground px-4 font-medium text-[14px] text-background outline-none transition-colors hover:bg-foreground/85 focus-visible:ring-2 focus-visible:ring-ring";

function OwnProposals({ proposals }: { proposals: readonly OwnProposal[] }) {
	if (proposals.length === 0) {
		return null;
	}
	return (
		<section aria-labelledby="own-proposals-title" className="mt-10">
			<h2
				className="font-semibold text-[20px] text-foreground tracking-tight"
				id="own-proposals-title"
			>
				Your proposals
			</h2>
			<ul className="mt-4 divide-y rounded-2xl border">
				{proposals.map((proposal) => (
					<li
						className="flex items-start justify-between gap-4 p-4"
						key={proposal.id}
					>
						<div className="min-w-0">
							<p className="break-words font-medium text-[15px] text-foreground">
								{proposal.headline}
							</p>
							<p className="mt-0.5 break-words text-[13px] text-foreground/55">
								{proposal.merchantName}
								{" · "}
								<LocalTime format="date" value={proposal.createdAt} />
							</p>
						</div>
						<p className="shrink-0 text-[13px] text-foreground/70">
							{PROPOSAL_STATE_LABELS[proposal.state]}
						</p>
					</li>
				))}
			</ul>
		</section>
	);
}

async function ProposalBody({ campaign }: { campaign?: string }) {
	const [session, seasons] = await Promise.all([
		getServerSession(),
		fetchDealsCalendar(),
	]);
	const calendar = (
		<DealsCalendar className="mt-10" now={Date.now()} seasons={seasons ?? []} />
	);
	if (!session) {
		return (
			<>
				<EmptyState
					action={
						<Link className={ACTION} href={loginHref(submitHref(campaign))}>
							Sign in
						</Link>
					}
					description="Sign in to propose a deal and to see where it stands."
					icon={<LogIn aria-hidden="true" className="size-5" />}
					title="Sign in to propose a deal"
				/>
				{calendar}
			</>
		);
	}
	const overview = await fetchDealProposals();
	if (!overview) {
		return (
			<ErrorState description="We could not load the form right now. The problem is on our side. Try again in a moment." />
		);
	}
	const open = overview.campaigns.length > 0;
	return (
		<>
			{open ? (
				<DealProposalForm campaign={campaign} overview={overview} />
			) : (
				<EmptyState
					description={
						seasons && seasons.length > 0
							? "Each sale takes deals from the date in the list below."
							: "Come back when the next sale is announced."
					}
					icon={<CalendarClock aria-hidden="true" className="size-5" />}
					title="No sale takes deals right now"
				/>
			)}
			<OwnProposals proposals={overview.proposals} />
			{!open && calendar}
		</>
	);
}

/** The deal form for signed-in members, without an invite link. */
export function MemberProposal({ campaign }: { campaign?: string }) {
	return (
		<PageShell width="narrow">
			<PageHeader
				className="mb-6"
				eyebrow="Deals"
				face="sans"
				subtitle="Propose a deal for a product or shop you run. Listing is free, and we check every deal before it goes live."
				title="List your deal"
			/>
			<ProposalBody campaign={campaign} />
		</PageShell>
	);
}
