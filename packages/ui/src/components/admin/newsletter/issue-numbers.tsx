"use client";

import {
	type IssueLink,
	type IssueStats,
	UNANSWERED_LEFT_OUT_REASON,
} from "@updatenight/types/newsletter";
import { AdminSection } from "@updatenight/ui/components/admin/admin-page";
import {
	clickRate,
	formatCount,
	formatRate,
	openRate,
	topLinks,
} from "./newsletter-format";
import { NumberRow as Row, RowsPanel } from "./newsletter-parts";

/** How many links the issue page lists. */
const TOP_LINKS = 8;

const SECTION_LABEL: Record<IssueLink["section"], string> = {
	tool: "Tool",
	news: "News",
	trending: "Trending",
	sponsor: "Sponsor",
	site: "Site",
};

/** What happened to an issue once it went out. */
export function IssueNumbers({ stats }: { stats: IssueStats }) {
	return (
		<AdminSection title="Numbers">
			<RowsPanel>
				<Row label="Recipients" value={formatCount(stats.recipients)} />
				<Row label="Handed to the provider" value={formatCount(stats.sent)} />
				<Row label="Delivered" value={formatCount(stats.delivered)} />
				<Row
					label="Opened"
					value={`${formatCount(stats.opened)} readers, ${formatRate(openRate(stats))}`}
				/>
				<Row label="Opens in total" value={formatCount(stats.opens)} />
				<Row
					label="Clicked"
					value={`${formatCount(stats.clicked)} readers, ${formatRate(clickRate(stats))}`}
				/>
				<Row label="Clicks in total" value={formatCount(stats.clicks)} />
				<Row label="Unsubscribed" value={formatCount(stats.unsubscribed)} />
				<Row label="Bounced" value={formatCount(stats.bounced)} />
				<Row label="Marked as spam" value={formatCount(stats.complained)} />
				<Row label="Failed" value={formatCount(stats.failed)} />
				<Row
					label="Left out after no answer"
					value={formatCount(stats.leftOut)}
				/>
				{stats.leftOut > 0 ? (
					<p className="pb-2 text-[13px] text-foreground/55">
						{UNANSWERED_LEFT_OUT_REASON}.
					</p>
				) : null}
			</RowsPanel>
		</AdminSection>
	);
}

/** The links readers clicked most. */
export function IssueTopLinks({ links }: { links: readonly IssueLink[] }) {
	const top = topLinks(links, TOP_LINKS);
	return (
		<AdminSection title="Top links">
			<RowsPanel>
				{top.length === 0 ? (
					<p className="py-2 text-[15px] text-foreground/55">
						{links.length === 0
							? "This issue has no links yet."
							: "No clicks yet."}
					</p>
				) : (
					<ol className="flex flex-col">
						{top.map((link) => (
							<li
								className="flex items-baseline justify-between gap-4 py-2 text-[15px]"
								key={link.url}
							>
								<span className="min-w-0">
									<a
										className="block truncate text-foreground underline-offset-4 hover:underline"
										href={link.url}
										rel="noopener noreferrer nofollow"
										target="_blank"
										title={link.url}
									>
										{link.label}
									</a>
									<span className="text-[13px] text-foreground/50">
										{SECTION_LABEL[link.section]}
									</span>
								</span>
								<span className="shrink-0 text-right text-foreground tabular-nums">
									{formatCount(link.clicks)}
									<span className="block text-[13px] text-foreground/50">
										{formatCount(link.uniqueClicks)} readers
									</span>
								</span>
							</li>
						))}
					</ol>
				)}
			</RowsPanel>
		</AdminSection>
	);
}
