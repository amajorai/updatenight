import {
	addLaunchDays,
	FREE_LAUNCH_PLACES,
	isLaunchDay,
	type LaunchesResult,
	launchDayStart,
} from "@updatenight/types/launches";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { Rocket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { EmptyState } from "@/src/components/community/empty-state";
import { RailNote } from "@/src/components/community/rail-note";
import {
	PRIMARY_ACTION,
	SECONDARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { LaunchDays, LaunchList } from "@/src/components/launches/launch-list";
import { ListPlace } from "@/src/components/list-place";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
import { COMMUNITY_MIN_ENTRIES } from "@/src/lib/community-sections";
import { placeName } from "@/src/lib/names";
import { communityListMetadata } from "@/src/lib/seo/community-metadata";
import { serverFetch } from "@/src/lib/server-api";
import { getSessionIfKnown } from "@/src/lib/session-if-known";
import { NO_INDEX } from "@/src/lib/site";

type LaunchesSearch = Promise<{ before?: string | string[] }>;

const getLaunches = cache(
	async (before: string | undefined): Promise<LaunchesResult> =>
		await serverFetch<LaunchesResult>(
			`/api/launches${before ? `?before=${before}` : ""}`
		)
);

/** The day an address asks for, or undefined for the front of the list. */
async function beforeOf(search: LaunchesSearch): Promise<string | undefined> {
	const { before } = await search;
	return typeof before === "string" && isLaunchDay(before) ? before : undefined;
}

function countLaunches({ launches, past, upcoming }: LaunchesResult): number {
	return [...past, ...upcoming].reduce(
		(total, group) => total + group.launches.length,
		launches.length
	);
}

// Indexed once it holds as many launches as the other community lists need.
// A page of older days is not indexed on its own.
export async function generateMetadata({
	searchParams,
}: {
	searchParams: LaunchesSearch;
}): Promise<Metadata> {
	const before = await beforeOf(searchParams);
	const count = before
		? 0
		: await getLaunches(undefined).then(countLaunches, () => 0);
	return communityListMetadata(
		{
			title: placeName("/launches"),
			description:
				"New projects launch here every day. See what is out today, vote for it, and pick a day for your own.",
			path: "/launches",
		},
		await searchParams,
		count >= COMMUNITY_MIN_ENTRIES ? undefined : NO_INDEX
	);
}

function LaunchesRail() {
	return (
		<div className="space-y-4">
			<RailNote
				href="/launches/new"
				linkLabel="Schedule a launch"
				title="Launch your project"
			>
				Pick a day and your project shows here for 24 hours of voting. Each day
				has {FREE_LAUNCH_PLACES} free places.
			</RailNote>
			<RailNote href="/projects" linkLabel="See projects" title="All projects">
				Everything builders shared, launched or not.
			</RailNote>
		</div>
	);
}

/** The front of the list: today, then the next days. */
function CurrentLaunches({
	authenticated,
	result,
}: {
	authenticated: boolean;
	result: LaunchesResult;
}) {
	const { launches, today, upcoming } = result;
	return (
		<>
			<section className="mt-10">
				<div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3">
					<h2 className={SECTION_TITLE}>Today</h2>
					{launches.length > 0 && (
						<p className="text-[13px] text-foreground/60">
							{"Voting ends "}
							<LocalTime
								format="shortDateTime"
								value={launchDayStart(addLaunchDays(today, 1))}
							/>
						</p>
					)}
				</div>
				{launches.length > 0 ? (
					<LaunchList
						authenticated={authenticated}
						launches={launches}
						voting="open"
					/>
				) : (
					<EmptyState
						actionHref="/launches/new"
						actionLabel="Schedule a launch"
						description="There is still a place for your project."
						icon={Rocket}
						title="No launches today"
					/>
				)}
			</section>
			{upcoming.length > 0 && (
				<section className="mt-10">
					<h2 className={SECTION_TITLE}>Coming up</h2>
					<LaunchDays
						authenticated={authenticated}
						groups={upcoming}
						voting="waiting"
					/>
				</section>
			)}
		</>
	);
}

export default async function LaunchesPage({
	searchParams,
}: {
	searchParams: LaunchesSearch;
}) {
	const before = await beforeOf(searchParams);
	const [result, session] = await Promise.all([
		getLaunches(before),
		getSessionIfKnown(),
	]);
	const authenticated = Boolean(session?.user);

	return (
		<NetworkLayout active="launches" rightRail={<LaunchesRail />}>
			<PageHeader
				actions={
					<Link className={PRIMARY_ACTION} href="/launches/new">
						Schedule a launch
					</Link>
				}
				subtitle="New projects every day. Vote for the ones you like while their day lasts."
				title={placeName("/launches")}
			/>
			<ListPlace key={before ?? "today"} />
			{!before && (
				<CurrentLaunches authenticated={authenticated} result={result} />
			)}
			{(before || result.past.length > 0) && (
				<section className="mt-10">
					<h2 className={SECTION_TITLE}>Past launches</h2>
					{result.past.length > 0 ? (
						<LaunchDays
							authenticated={authenticated}
							groups={result.past}
							voting="closed"
						/>
					) : (
						<p className="mt-4 text-[14px] text-foreground/60">
							No launches before this day.
						</p>
					)}
				</section>
			)}
			{(before || result.older) && (
				<nav aria-label="Launch days" className="mt-8 flex flex-wrap gap-2">
					{before && (
						<Link className={SECONDARY_ACTION} href="/launches">
							Back to today
						</Link>
					)}
					{result.older && (
						<Link
							className={SECONDARY_ACTION}
							href={`/launches?before=${result.older}`}
						>
							Older launches
						</Link>
					)}
				</nav>
			)}
		</NetworkLayout>
	);
}
