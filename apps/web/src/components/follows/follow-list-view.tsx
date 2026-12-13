import type { FollowListResult, FollowTargetKind } from "@updatenight/types";
import { EntryLogoTile } from "@updatenight/ui/components/entry-card-media";
import { ArrowLeft, Users } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import {
	PANEL_HOVER,
	pillClass,
	QUIET_LINK,
} from "@/src/components/gallery/gallery-classes";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import {
	followersPath,
	followingPath,
	followPagePath,
	hiddenFollowersNote,
	listPages,
} from "@/src/lib/follows";

export type FollowListTab = "followers" | "following";

const since = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
});

function emptyText(tab: FollowListTab, name: string) {
	return tab === "followers"
		? {
				description: `People who follow ${name} show up here.`,
				title: "No followers yet",
			}
		: {
				description: `People and publishers ${name} follows show up here.`,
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
			{kind === "person" && (
				<nav aria-label="Follows" className="mb-6 flex gap-2">
					<Link
						aria-current={tab === "followers" ? "page" : undefined}
						className={pillClass(tab === "followers")}
						href={followersPath(kind, targetKey)}
					>
						Followers
					</Link>
					<Link
						aria-current={tab === "following" ? "page" : undefined}
						className={pillClass(tab === "following")}
						href={followingPath(targetKey)}
					>
						Following
					</Link>
				</nav>
			)}
			{list.items.length === 0 && !note ? (
				<EmptyState
					actionHref={followPagePath(kind, targetKey)}
					actionLabel={`Back to ${list.name}`}
					description={empty.description}
					icon={Users}
					title={empty.title}
				/>
			) : (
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
									<span className="block truncate text-[13.5px] text-foreground/55">
										{item.summary ||
											(item.kind === "person" ? `@${item.key}` : "Publisher")}
									</span>
								</span>
								<span className="hidden shrink-0 text-[12.5px] text-foreground/45 sm:block">
									Since {since.format(new Date(item.since))}
								</span>
							</Link>
						</li>
					))}
				</ul>
			)}
			{note && <p className="mt-4 text-[13.5px] text-foreground/50">{note}</p>}
			{pages > 1 && (
				<nav
					aria-label="Pages"
					className="mt-6 flex items-center justify-between gap-3"
				>
					{list.page > 1 ? (
						<Link className={pillClass(false)} href={pageHref(list.page - 1)}>
							Newer
						</Link>
					) : (
						<span />
					)}
					<span className="text-[13.5px] text-foreground/50 tabular-nums">
						Page {list.page} of {pages}
					</span>
					{list.page < pages ? (
						<Link className={pillClass(false)} href={pageHref(list.page + 1)}>
							Older
						</Link>
					) : (
						<span />
					)}
				</nav>
			)}
		</PageShell>
	);
}
