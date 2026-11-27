import type { BuildEvent, PageResult } from "@updatenight/types";
import { buttonVariants } from "@updatenight/ui/components/button";
import { CalendarDays, FlagTriangleRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import { EventCard } from "@/src/components/community/event-card";
import { EventComposer } from "@/src/components/community/event-composer";
import { NetworkLayout } from "@/src/components/network-layout";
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
					<section className="rounded-2xl border border-border/70 bg-card p-4">
						<FlagTriangleRight className="size-4 text-foreground/45" />
						<p className="mt-3 font-semibold text-sm">A reason to ship</p>
						<p className="mt-1.5 text-foreground/50 text-xs leading-relaxed">
							Challenges give builders a shared prompt and a date to show what
							they made.
						</p>
					</section>
					<section className="rounded-2xl bg-foreground p-4 text-background">
						<CalendarDays className="size-4 text-background/70" />
						<p className="mt-3 font-semibold text-sm">
							Have an idea for a build?
						</p>
						<p className="mt-1.5 text-background/65 text-xs leading-relaxed">
							Host a challenge, hackathon, or community meetup.
						</p>
						<Link
							className="mt-3 inline-flex items-center gap-1 font-semibold text-xs hover:underline"
							href="/portfolio"
						>
							Set up a public profile
						</Link>
					</section>
				</div>
			}
		>
			<div>
				<div className="flex flex-wrap items-end justify-between gap-4">
					<div>
						<p className="font-medium text-[10px] text-foreground/40 uppercase tracking-[0.14em]">
							Builder network / Challenges
						</p>
						<h1 className="mt-2 font-semibold text-3xl tracking-[-0.04em] sm:text-4xl">
							Build something with us.
						</h1>
						<p className="mt-2 max-w-xl text-foreground/55 text-sm leading-relaxed">
							Find a prompt, join a sprint, or meet other people shipping
							software.
						</p>
					</div>
					<EventComposer initiallyOpen={params.host === "true"} />
				</div>

				<search className="mt-6 flex gap-2">
					<form action="/events" className="flex w-full gap-2">
						<label className="sr-only" htmlFor="event-search">
							Search challenges and events
						</label>
						<input
							className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-card px-3.5 text-sm outline-none placeholder:text-foreground/35 focus-visible:ring-2 focus-visible:ring-ring"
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
						<button className={buttonVariants({ size: "lg" })} type="submit">
							Search
						</button>
					</form>
				</search>

				<div className="mt-5 flex flex-wrap items-center gap-2">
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
								className={
									window === value
										? "rounded-full bg-foreground px-3 py-1.5 font-medium text-background text-xs"
										: "rounded-full border border-border px-3 py-1.5 font-medium text-foreground/55 text-xs hover:text-foreground"
								}
								href={`/events?${queryParams.toString()}`}
								key={value}
							>
								{value === "upcoming" ? "Upcoming" : "Past"}
							</Link>
						);
					})}
					<span className="mx-1 h-4 w-px bg-border" />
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
								className={
									isActive
										? "rounded-full bg-foreground/7 px-3 py-1.5 font-medium text-foreground text-xs"
										: "rounded-full px-3 py-1.5 font-medium text-foreground/45 text-xs hover:text-foreground"
								}
								href={`/events?${queryParams.toString()}`}
								key={eventType.value || "all"}
							>
								{eventType.label}
							</Link>
						);
					})}
				</div>

				<div className="mt-6 flex items-center justify-between gap-3">
					<h2 className="font-semibold text-base">
						{window === "past" ? "Past events" : "Coming up"}
					</h2>
					<span className="flex items-center gap-1 text-foreground/40 text-xs">
						<span>{total}</span>
						<span>{total === 1 ? "event" : "events"}</span>
					</span>
				</div>
				{events.length > 0 ? (
					<div className="mt-4 space-y-3">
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
