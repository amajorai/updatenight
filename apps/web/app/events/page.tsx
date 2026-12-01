import type { BuildEvent, PageResult } from "@updatenight/types";
import { FlagTriangleRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import { EventCard } from "@/src/components/community/event-card";
import { EventComposer } from "@/src/components/community/event-composer";
import { RailNote } from "@/src/components/community/rail-note";
import {
	pillClass,
	SEARCH_FIELD,
	SECONDARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Challenges and events",
	description:
		"Join software build challenges, hackathons, and events hosted by the community.",
};

const eventTypes = [
	{ label: "Everything", value: "" },
	{ label: "Challenges", value: "challenge" },
	{ label: "Hackathons", value: "hackathon" },
	{ label: "Meetups", value: "meetup" },
] as const;

async function getEvents(
	query: URLSearchParams
): Promise<PageResult<BuildEvent>> {
	try {
		return await serverFetch<PageResult<BuildEvent>>(
			`/api/community/events?${query.toString()}`
		);
	} catch {
		return { items: [], limit: 24, page: 1, total: 0 };
	}
}

export default async function EventsPage({
	searchParams,
}: {
	searchParams: Promise<{
		host?: string;
		q?: string;
		type?: string;
		window?: string;
	}>;
}) {
	const params = await searchParams;
	const window = params.window === "past" ? "past" : "upcoming";
	const query = new URLSearchParams({ window, limit: "24" });
	if (params.q) {
		query.set("q", params.q);
	}
	if (
		params.type === "challenge" ||
		params.type === "hackathon" ||
		params.type === "meetup"
	) {
		query.set("type", params.type);
	}
	const { items: events, total } = await getEvents(query);

	return (
		<NetworkLayout
			active="events"
			rightRail={
				<div className="space-y-4">
					<RailNote title="A reason to ship">
						Challenges give builders a shared prompt and a date to show what
						they made.
					</RailNote>
					<RailNote
						href="/portfolio"
						linkLabel="Set up a public profile"
						title="Have an idea for a build?"
					>
						Host a challenge, hackathon, or community meetup.
					</RailNote>
				</div>
			}
		>
			<div>
				<PageHeader
					actions={<EventComposer initiallyOpen={params.host === "true"} />}
					eyebrow="Builder network"
					subtitle="Find a prompt, join a sprint, or meet other people shipping software."
					title="Build something with us."
				/>

				<search className="mt-8 flex gap-2">
					<form action="/events" className="flex w-full gap-2">
						<label className="sr-only" htmlFor="event-search">
							Search challenges and events
						</label>
						<input
							className={`${SEARCH_FIELD} min-w-0 flex-1`}
							defaultValue={params.q}
							id="event-search"
							maxLength={100}
							name="q"
							placeholder="Search by name, topic, or format"
						/>
						<input name="window" type="hidden" value={window} />
						{params.type && (
							<input name="type" type="hidden" value={params.type} />
						)}
						<button className={SECONDARY_ACTION} type="submit">
							Search
						</button>
					</form>
				</search>

				<div className="mt-5 flex flex-wrap items-center gap-1.5">
					{(["upcoming", "past"] as const).map((value) => {
						const queryParams = new URLSearchParams({ window: value });
						if (params.q) {
							queryParams.set("q", params.q);
						}
						if (params.type) {
							queryParams.set("type", params.type);
						}
						return (
							<Link
								aria-current={window === value ? "page" : undefined}
								className={pillClass(window === value)}
								href={`/events?${queryParams.toString()}`}
								key={value}
							>
								{value === "upcoming" ? "Upcoming" : "Past"}
							</Link>
						);
					})}
					<span aria-hidden="true" className="mx-1.5 h-5 w-px bg-border" />
					{eventTypes.map((eventType) => {
						const queryParams = new URLSearchParams({ window });
						if (params.q) {
							queryParams.set("q", params.q);
						}
						if (eventType.value) {
							queryParams.set("type", eventType.value);
						}
						const isActive = (params.type ?? "") === eventType.value;
						return (
							<Link
								aria-current={isActive ? "page" : undefined}
								className={pillClass(isActive)}
								href={`/events?${queryParams.toString()}`}
								key={eventType.value || "all"}
							>
								{eventType.label}
							</Link>
						);
					})}
				</div>

				<div className="mt-10 flex items-baseline justify-between gap-3">
					<h2 className={SECTION_TITLE}>
						{window === "past" ? "Past events" : "Coming up"}
					</h2>
					<span className="flex items-center gap-1 text-[13px] text-foreground/45">
						<span>{total}</span>
						<span>{total === 1 ? "event" : "events"}</span>
					</span>
				</div>
				{events.length > 0 ? (
					<div className="mt-4 grid gap-x-5 gap-y-9 sm:grid-cols-2">
						{events.map((event) => (
							<EventCard event={event} key={event.id} />
						))}
					</div>
				) : (
					<div className="mt-4">
						<EmptyState
							actionHref="/events?host=true"
							actionLabel="Host the first challenge"
							description="No events match yet. Set a prompt and a date, then invite the community to build with you."
							icon={FlagTriangleRight}
							title="The calendar is open"
						/>
					</div>
				)}
			</div>
		</NetworkLayout>
	);
}
