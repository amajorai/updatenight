import { EmptyState } from "@updatenight/ui/components/empty";
import { Mail } from "lucide-react";
import { JsonLd } from "@/src/components/json-ld";
import { ArchiveFilters } from "@/src/components/newsletter/archive-filters";
import { CadenceCards } from "@/src/components/newsletter/cadence-cards";
import { IssueArchive } from "@/src/components/newsletter/issue-archive";
import {
	fetchArchivePage,
	fetchDailyAvailable,
} from "@/src/components/newsletter/issue-data";
import {
	archiveKind,
	issueHref,
	NEWSLETTER_PATH,
} from "@/src/components/newsletter/issue-format";
import { SubscribeField } from "@/src/components/newsletter/subscribe-field";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import type { IssuePage } from "@/src/lib/newsletter";
import {
	newsletterPageMetadata,
	requireNewsletterPublic,
} from "@/src/lib/newsletter-public";
import type { SearchParams } from "@/src/lib/seo/metadata";
import { listPageMetadata } from "@/src/lib/seo/pages";
import { itemListJsonLd } from "@/src/lib/seo/structured-data";

const PAGE_TITLE = "Newsletter";

export const generateMetadata = newsletterPageMetadata(
	listPageMetadata({
		title: "The Update Night newsletter",
		description:
			"A short weekly email with the best new AI tools, agent skills, MCP servers and developer news, free every Saturday. Past issues are here to read.",
		path: NEWSLETTER_PATH,
	})
);

/** The weekly issues of the first page as an ItemList; daily issues are for paid plans. */
function ArchiveJsonLd({ page }: { page: IssuePage }) {
	const items = page.issues
		.filter((issue) => issue.kind === "weekly")
		.map((issue) => ({ name: issue.subject, path: issueHref(issue.slug) }));
	if (items.length === 0) {
		return null;
	}
	return (
		<JsonLd
			data={itemListJsonLd({
				name: "Update Night weekly digest",
				path: NEWSLETTER_PATH,
				items,
			})}
		/>
	);
}

function emptyText(kind: string | undefined): string {
	if (kind === "daily") {
		return "Daily issues show up here once the first one is sent.";
	}
	return "The weekly digest goes out on Saturdays. Each issue shows up here once it is sent.";
}

export default async function NewsletterPage({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	requireNewsletterPublic();
	const kind = archiveKind((await searchParams).kind);
	const [page, dailyAvailable] = await Promise.all([
		fetchArchivePage(kind),
		fetchDailyAvailable(),
	]);

	return (
		<PageShell>
			<section className="pt-6 pb-14 text-center sm:pt-12 sm:pb-20">
				<PageHeader
					align="center"
					eyebrow={PAGE_TITLE}
					subtitle="The best new AI tools, agent skills, MCP servers and news of the week, picked from what the community shared. Short, plain and free."
					title={
						<>
							Update Night, <br className="hidden sm:block" />
							<em className="text-foreground/55 italic">in your inbox.</em>
						</>
					}
				/>
				<SubscribeField source="newsletter-page" />
				<p className="mt-3 text-[13px] text-foreground/45">
					We send a link to confirm the address first. Every email has a
					one-click unsubscribe.
				</p>
			</section>

			<CadenceCards dailyAvailable={dailyAvailable} />

			<section aria-labelledby="past-issues" className="mt-16 sm:mt-20">
				<div className="mb-8 flex flex-wrap items-end justify-between gap-4">
					<h2
						className="font-display font-normal text-[36px] text-foreground leading-none tracking-[-0.01em] sm:text-[44px]"
						id="past-issues"
					>
						Past issues
					</h2>
					<ArchiveFilters active={kind} />
				</div>
				{page === null && (
					<p className="rounded-2xl bg-frame px-5 py-4 text-[14.5px] text-foreground/70">
						The archive could not be loaded right now. Try again in a few
						minutes.
					</p>
				)}
				{page && page.issues.length === 0 && (
					<EmptyState
						description={emptyText(kind)}
						icon={<Mail aria-hidden="true" className="size-5" />}
						title="No issues yet"
					/>
				)}
				{page && page.issues.length > 0 && (
					<IssueArchive
						dailyAvailable={dailyAvailable}
						initialIssues={page.issues}
						initialNextBefore={page.nextBefore}
						key={kind ?? "all"}
						kind={kind}
					/>
				)}
			</section>
			{page && !kind && <ArchiveJsonLd page={page} />}
		</PageShell>
	);
}
