"use client";

import { useQuery } from "@tanstack/react-query";
import {
	AdminPage,
	AdminPageHeader,
} from "@updatenight/ui/components/admin/admin-page";
import { ImportSection } from "./import-section";
import { IssuesSection } from "./issues-section";
import { NEWSLETTER_KEYS, type NewsletterApi } from "./newsletter-api";
import { ErrorBlock, LoadingBlock } from "./newsletter-parts";
import {
	AutomationSection,
	GrowthSection,
	NewsletterStats,
} from "./overview-sections";
import { SubscribersSection } from "./subscribers-section";

export type {
	AdminIssueDetail,
	DraftResult,
	ImportWriteResult,
	IssueTextPatch,
	NewsletterApi,
	NewsletterWriteResult,
	SubscriberPage,
	SubscriberQuery,
} from "./newsletter-api";

/** The numbers, automation, growth and issues: one read of the overview. */
function OverviewBlocks({ api }: { api: NewsletterApi }) {
	const overview = useQuery({
		queryKey: NEWSLETTER_KEYS.overview,
		queryFn: () => api.overview(),
	});
	if (overview.isPending) {
		return (
			<div className="flex flex-col gap-3">
				<LoadingBlock className="h-36" label="Loading the numbers" />
				<LoadingBlock className="h-72" label="Loading the growth chart" />
				<LoadingBlock className="h-56" label="Loading the issues" />
			</div>
		);
	}
	if (overview.isError) {
		return (
			<ErrorBlock
				message="The newsletter numbers could not be loaded."
				onRetry={() => overview.refetch()}
			/>
		);
	}
	const data = overview.data;
	return (
		<>
			<NewsletterStats overview={data} />
			<AutomationSection automation={data.automation} next={data.next} />
			<GrowthSection overview={data} />
			<IssuesSection api={api} issues={data.issues} />
		</>
	);
}

/** The admin newsletter page: what Substack's dashboard shows, and more. */
export function NewsletterView({ api }: { api: NewsletterApi }) {
	return (
		<AdminPage className="gap-12">
			<AdminPageHeader
				subtitle="The free weekly digest and the daily digest of the paid plans: readers, issues and how each issue did."
				title="Newsletter"
			/>
			<OverviewBlocks api={api} />
			<SubscribersSection api={api} />
			<ImportSection api={api} />
		</AdminPage>
	);
}
