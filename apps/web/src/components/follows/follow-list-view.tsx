import type { FollowListResult, FollowTargetKind } from "@updatenight/types";
import { EntryLogoTile } from "@updatenight/ui/components/entry-card-media";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { ArrowLeft, Users } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import {
	PANEL_HOVER,
	pillClass,
	QUIET_LINK,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { ListPlace } from "@/src/components/list-place";
import { TabSlide } from "@/src/components/motion/tab-slide";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import {
	followersPath,
	followingPath,
	followPagePath,
	hiddenFollowersNote,
	listPages,
} from "@/src/lib/follows";
import { FollowListSample } from "./follow-list-sample";
import { FollowTopicList } from "./follow-topic-list";

export type FollowListTab = "followers" | "following";

function emptyText(tab: FollowListTab, name: string) {
	return tab === "followers"
		? {
				description: `People who follow ${name} show up here.`,
				title: "No followers yet",
			}
		: {
				description: `People, publishers and topics ${name} follows show up here.`,
				title: "Not following anyone yet",
			};
}

/**
 * The followers of a person or publisher, or who a person follows: one
 * page of the list, newest first, with a pager.
 */
export function FollowListView({
	kind,
	list,
	tab,
	targetKey,
}: {
	kind: FollowTargetKind;
	list: FollowListResult;
	tab: FollowListTab;
	/** The handle of a person, the slug of a publisher. */
	targetKey: string;
}) {
	const base =
		tab === "followers"
			? followersPath(kind, targetKey)
			: followingPath(targetKey);
	const pages = listPages(list);
	const note = tab === "followers" ? hiddenFollowersNote(list.hidden) : null;
	const empty = emptyText(tab, list.name);
	const topics = list.topics ?? [];
	// The list got shorter than the page of the address.
	const past = list.items.length === 0 && list.page > 1 && list.total > 0;
	const pageHref = (page: number) => (page > 1 ? `${base}?page=${page}` : base);

	return (
		<PageShell width="narrow">
			<PageHeader
				breadcrumbs={
					<Link className={QUIET_LINK} href={followPagePath(kind, targetKey)}>
						<ArrowLeft aria-hidden="true" className="size-4" />
						{list.name}
					</Link>
				}
				className="mb-6"
				title={tab === "followers" ? "Followers" : "Following"}
			/>
			<div data-swipe-tabs={kind === "person" ? "" : undefined}>
				{kind === "person" && (
					<nav aria-label="Follows" className="mb-6 flex gap-2" data-tab-row="">
						<Link
							aria-current={tab === "followers" ? "page" : undefined}
							className={pillClass(tab === "followers")}
							data-tab="followers"
							href={followersPath(kind, targetKey)}
						>
							Followers
						</Link>
						<Link
							aria-current={tab === "following" ? "page" : undefined}
							className={pillClass(tab === "following")}
							data-tab="following"
							href={followingPath(targetKey)}
						>
							Following
						</Link>
					</nav>
				)}
				<ListPlace key={`${base}:${list.page}`} />
				<TabSlide name="follows" peek={<FollowListSample />} value={tab}>
					{past && (
						<EmptyState
							actionHref={base}
							actionLabel="Go to the first page"
							description="The list is shorter than this page number."
							icon={Users}
							title="Nothing on this page"
						/>
					)}
					{topics.length > 0 && (
						<section aria-labelledby="follow-topics" className="mb-8">
							<h2 className={`${SECTION_TITLE} mb-3`} id="follow-topics">
								Topics
							</h2>
							<FollowTopicList handle={targetKey} topics={topics} />
						</section>
					)}
					{topics.length > 0 && list.items.length > 0 && (
						<h2 className={`${SECTION_TITLE} mb-3`}>People and publishers</h2>
					)}
					{!past && list.items.length === 0 && topics.length === 0 && !note && (
						<EmptyState
							actionHref={followPagePath(kind, targetKey)}
							actionLabel={`Back to ${list.name}`}
							description={empty.description}
							icon={Users}
							title={empty.title}
						/>
					)}
					{list.items.length > 0 && (
						<ul className="flex flex-col gap-2">
							{list.items.map((item) => (
								<li key={`${item.kind}:${item.key}`}>
									<Link
										className={`${PANEL_HOVER} flex items-center gap-4 px-4 py-3.5 outline-none focus-visible:ring-2 focus-visible:ring-ring`}
										href={followPagePath(item.kind, item.key)}
									>
										<EntryLogoTile
											className="size-11 shrink-0 rounded-[12px] font-display text-xl"
											logo={item.logo}
											name={item.name}
										/>
										<span className="min-w-0 flex-1">
											<span className="block truncate font-medium text-[15px] text-foreground">
												{item.name}
											</span>
											<span className="block truncate text-[13.5px] text-foreground/60">
												{item.summary ||
													(item.kind === "person"
														? `@${item.key}`
														: "Publisher")}
											</span>
										</span>
										<span className="hidden shrink-0 text-[12.5px] text-foreground/60 sm:block">
											Since <LocalTime format="date" value={item.since} />
										</span>
									</Link>
								</li>
							))}
						</ul>
					)}
					{note && (
						<p className="mt-4 text-[13.5px] text-foreground/60">{note}</p>
					)}
					{pages > 1 && !past && (
						<nav
							aria-label="Pages"
							className="mt-6 flex items-center justify-between gap-3"
						>
							{list.page > 1 ? (
								<Link
									className={pillClass(false)}
									href={pageHref(list.page - 1)}
								>
									Newer
								</Link>
							) : (
								<span />
							)}
							<span className="text-[13.5px] text-foreground/60 tabular-nums">
								Page {list.page} of {pages}
							</span>
							{list.page < pages ? (
								<Link
									className={pillClass(false)}
									href={pageHref(list.page + 1)}
								>
									Older
								</Link>
							) : (
								<span />
							)}
						</nav>
					)}
				</TabSlide>
			</div>
		</PageShell>
	);
}
