import type { BuildEvent, PageResult } from "@updatenight/types";
import { FlagTriangleRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import { EventCard } from "@/src/components/community/event-card";
import { EventComposer } from "@/src/components/community/event-composer";
import {
	ListPager,
	NothingListed,
} from "@/src/components/community/list-pager";
import { RailNote } from "@/src/components/community/rail-note";
import { ErrorState } from "@/src/components/error-state";
import {
	pillClass,
	SEARCH_FIELD,
	SECONDARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { ListPlace } from "@/src/components/list-place";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
import { sectionRobots } from "@/src/lib/community-sections-data";
import { listHref, pageOf, pagesOf } from "@/src/lib/list-pages";
import { placeName } from "@/src/lib/names";
import { communityListMetadata } from "@/src/lib/seo/community-metadata";
import type { ListMetadataInput, SearchParams } from "@/src/lib/seo/metadata";
import { serverFetch } from "@/src/lib/server-api";

const LIST = {
	path: "/events",
	title: placeName("/events"),
	description:
		"Join software build challenges, hackathons, and events hosted by the community.",
} satisfies ListMetadataInput;

// Indexed and listed in the sitemap once the section has 3 or more real
// entries (src/lib/community-sections.ts).
export async function generateMetadata({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
	return communityListMetadata(
		LIST,
		await searchParams,
		await sectionRobots("events")
	);
}

const eventTypes = [
	{ label: "Everything", value: "" },
	{ label: "Challenges", value: "challenge" },
	{ label: "Hackathons", value: "hackathon" },
	{ label: "Meetups", value: "meetup" },
] as const;

const PATH = "/events";

/** One page of the list, or null when the API could not answer. */
async function getEvents(
	query: URLSearchParams
): Promise<PageResult<BuildEvent> | null> {
	try {
		return await serverFetch<PageResult<BuildEvent>>(
			`/api/community/events?${query.toString()}`
		);
	} catch {
		return null;
	}
}

/** The filters in the address; the upcoming ones have no `window`. */
interface EventFilters extends Record<string, string | undefined> {
	q?: string;
	type?: string;
	window?: "past";
}

/** What a list without any challenge says. */
function NoEvents({ past }: { past: boolean }) {
	return past ? (
		<EmptyState
			actionHref={PATH}
			actionLabel="See what is coming up"
			description="Challenges move here when they end."
			icon={FlagTriangleRight}
			title="No past challenges yet"
		/>
	) : (
		<EmptyState
			actionHref="/events?host=true"
			actionLabel="Host the first challenge"
			description="Host one and it shows up here."
			icon={FlagTriangleRight}
			title="No challenges yet"
		/>
	);
}

/** One page of the challenges, or why there are none on it. */
function EventList({
	filters,
	page,
	result,
}: {
	filters: EventFilters;
	page: number;
	result: PageResult<BuildEvent>;
}) {
	const { items, limit, total } = result;
	if (items.length === 0) {
		return total > 0 || filters.q || filters.type ? (
			<NothingListed
				filters={filters}
				noun="challenges"
				path={PATH}
				total={total}
			>
				{null}
			</NothingListed>
		) : (
			<NoEvents past={filters.window === "past"} />
		);
	}
	return (
		<>
			<ListPlace key={listHref(PATH, filters, page)} />
			<div className="grid gap-x-5 gap-y-9 sm:grid-cols-2">
				{items.map((event) => (
					<EventCard event={event} key={event.id} />
				))}
			</div>
			<ListPager
				filters={filters}
				page={page}
				pages={pagesOf(total, limit)}
				path={PATH}
			/>
		</>
	);
}

export default async function EventsPage({
	searchParams,
}: {
	searchParams: Promise<{
		page?: string;
		q?: string;
		type?: string;
		window?: string;
	}>;
}) {
	const params = await searchParams;
	const type = eventTypes.find(({ value }) => value === params.type)?.value;
	const filters: EventFilters = {
		q: params.q || undefined,
		type: type || undefined,
		window: params.window === "past" ? "past" : undefined,
	};
	const page = pageOf(params.page);
	const query = new URLSearchParams({
		window: filters.window ?? "upcoming",
		limit: "24",
		page: String(page),
	});
	if (filters.q) {
		query.set("q", filters.q);
	}
	if (filters.type) {
		query.set("type", filters.type);
	}
	const result = await getEvents(query);

	return (
		<NetworkLayout
			active="events"
			rightRail={
				<div className="space-y-4">
					<RailNote
						href="/portfolio"
						linkLabel="Set up a public profile"
						title="Hosting something?"
					>
						Post a challenge, hackathon or meetup here.
					</RailNote>
				</div>
			}
		>
			<div>
				<PageHeader actions={<EventComposer />} title={placeName(PATH)} />

				<search className="mt-8 flex gap-2">
					<form
						action={PATH}
						className="flex w-full gap-2"
						key={listHref(PATH, filters)}
					>
						<label className="sr-only" htmlFor="event-search">
							Search challenges
						</label>
						<input
							className={`${SEARCH_FIELD} min-w-0 flex-1`}
							defaultValue={filters.q}
							id="event-search"
							maxLength={100}
							name="q"
							placeholder="Search by name, topic, or format"
						/>
						{filters.window && (
							<input name="window" type="hidden" value={filters.window} />
						)}
						{filters.type && (
							<input name="type" type="hidden" value={filters.type} />
						)}
						<button className={SECONDARY_ACTION} type="submit">
							Search
						</button>
					</form>
				</search>

				<div className="mt-5 flex flex-wrap items-center gap-1.5">
					{([undefined, "past"] as const).map((window) => (
						<Link
							aria-current={filters.window === window ? "page" : undefined}
							className={pillClass(filters.window === window)}
							href={listHref(PATH, { ...filters, window })}
							key={window ?? "upcoming"}
						>
							{window ? "Past" : "Upcoming"}
						</Link>
					))}
					<span aria-hidden="true" className="mx-1.5 h-5 w-px bg-border" />
					{eventTypes.map((eventType) => {
						const isActive = (filters.type ?? "") === eventType.value;
						return (
							<Link
								aria-current={isActive ? "page" : undefined}
								className={pillClass(isActive)}
								href={listHref(PATH, { ...filters, type: eventType.value })}
								key={eventType.value || "all"}
							>
								{eventType.label}
							</Link>
						);
					})}
				</div>

				<div className="mt-10 flex items-baseline justify-between gap-3">
					<h2 className={SECTION_TITLE}>
						{filters.window ? "Past challenges" : "Coming up"}
					</h2>
					{result && (
						<span className="flex items-center gap-1 text-[13px] text-foreground/60">
							<span>{result.total}</span>
							<span>{result.total === 1 ? "challenge" : "challenges"}</span>
						</span>
					)}
				</div>
				<div className="mt-4">
					{result ? (
						<EventList filters={filters} page={page} result={result} />
					) : (
						<ErrorState
							description="We could not load the challenges right now. Try again in a moment."
							title="The challenges did not load"
						/>
					)}
				</div>
			</div>
		</NetworkLayout>
	);
}
