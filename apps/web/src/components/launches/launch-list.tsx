import type { LaunchDayGroup, LaunchItem } from "@updatenight/types/launches";
import { EntryLogoImage } from "@updatenight/ui/components/entry-logo-image";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { AVATAR, RULED } from "@/src/components/gallery/gallery-classes";
import { sourceIconUrl } from "@/src/lib/news";
import { launchDayLabel } from "./launch-days";
import { LaunchVote } from "./launch-vote";

/** Voting is open today, over on a past day and not yet open before. */
export type VotingState = "closed" | "open" | "waiting";

function LaunchIcon({ item }: { item: LaunchItem }) {
	const icon = sourceIconUrl(item.project.demoUrl ?? "", 128);
	const letter = (
		<span aria-hidden="true" className={cn(AVATAR, "size-11 text-[15px]")}>
			{item.project.title.slice(0, 1).toUpperCase()}
		</span>
	);
	return icon ? (
		<EntryLogoImage
			className="size-11 shrink-0 rounded-[22%] bg-background object-cover ring-1 ring-black/5"
			fallback={letter}
			src={icon}
		/>
	) : (
		letter
	);
}

function VoteCount({ count }: { count: number }) {
	return (
		<span className="shrink-0 text-[13px] text-foreground/60 tabular-nums">
			{count} {count === 1 ? "vote" : "votes"}
		</span>
	);
}

function LaunchRow({
	authenticated,
	item,
	voting,
}: {
	authenticated: boolean;
	item: LaunchItem;
	voting: VotingState;
}) {
	const { project } = item;
	return (
		<li
			className="flex items-center gap-3.5 px-4 py-3.5 sm:px-5"
			data-key-row=""
		>
			<LaunchIcon item={item} />
			<div className="min-w-0 flex-1">
				<h3 className="truncate font-medium text-[15px] text-foreground tracking-[-0.01em]">
					<Link className="hover:underline" href={`/projects/${project.id}`}>
						{project.title}
					</Link>
				</h3>
				<p className="line-clamp-2 text-[13.5px] text-foreground/60 leading-snug">
					{project.tagline}
				</p>
				<p className="mt-1 truncate text-[12.5px] text-foreground/60">
					{"by "}
					<Link
						className="hover:text-foreground hover:underline"
						href={`/people/${project.owner.handle}`}
					>
						{project.owner.name}
					</Link>
				</p>
			</div>
			{voting === "open" && (
				<LaunchVote
					authenticated={authenticated}
					id={item.id}
					initial={{ liked: item.liked, likeCount: item.likeCount }}
					key={`${item.id}:${item.likeCount}:${item.liked}`}
				/>
			)}
			{voting === "closed" && <VoteCount count={item.likeCount} />}
		</li>
	);
}

/** The launches of one day, in the order the API gives. */
export function LaunchList({
	authenticated,
	launches,
	voting,
}: {
	authenticated: boolean;
	launches: readonly LaunchItem[];
	voting: VotingState;
}) {
	return (
		<ol className={cn(RULED, "divide-y divide-border")}>
			{launches.map((item) => (
				<LaunchRow
					authenticated={authenticated}
					item={item}
					key={item.id}
					voting={voting}
				/>
			))}
		</ol>
	);
}

/** Several days, each under its own date. */
export function LaunchDays({
	authenticated,
	groups,
	voting,
}: {
	authenticated: boolean;
	groups: readonly LaunchDayGroup[];
	voting: VotingState;
}) {
	return (
		<div className="mt-4 space-y-6">
			{groups.map((group) => (
				<section key={group.day}>
					<h3 className="mb-2 text-[13.5px] text-foreground/60">
						<time dateTime={group.day}>{launchDayLabel(group.day)}</time>
					</h3>
					<LaunchList
						authenticated={authenticated}
						launches={group.launches}
						voting={voting}
					/>
				</section>
			))}
		</div>
	);
}
