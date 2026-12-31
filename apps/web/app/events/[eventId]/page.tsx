import type { BuildEvent } from "@updatenight/types";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, type ReactNode } from "react";
import { EventActions } from "@/src/components/community/event-actions";
import { eventPlaceFacts } from "@/src/components/community/event-place";
import {
	CARD,
	CARD_ACTION,
	CARD_TEXT,
	RowText,
} from "@/src/components/community/home-rail-parts";
import {
	AVATAR,
	RULED,
	SECTION_TITLE,
	TAG,
} from "@/src/components/gallery/gallery-classes";
import { NetworkLayout } from "@/src/components/network-layout";
import { isNotFoundError } from "@/src/lib/api-error";
import { eventHasContent } from "@/src/lib/community-sections";
import { isCommunitySectionOpen } from "@/src/lib/community-sections-data";
import { eventMetadata } from "@/src/lib/seo/community-metadata";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

const eventTypeLabels = {
	challenge: "Build challenge",
	hackathon: "Hackathon",
	meetup: "Community event",
} as const;

/**
 * The event, or null when there is none. Any other failure goes on to the
 * error screen: an event the API could not read is not a missing one.
 */
const getEvent = cache(async (eventId: string): Promise<BuildEvent | null> => {
	try {
		return await serverFetch<BuildEvent>(`/api/community/events/${eventId}`);
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
});

// Indexed only while the section is open to search and this page has real
// content (src/lib/community-sections.ts).
export async function generateMetadata({
	params,
}: {
	params: Promise<{ eventId: string }>;
}): Promise<Metadata> {
	const { eventId } = await params;
	const found = await getEvent(eventId);
	if (!found) {
		return { robots: NO_INDEX, title: "Community event" };
	}
	const indexed =
		eventHasContent(found) && (await isCommunitySectionOpen("events"));
	return eventMetadata(found, indexed);
}

export default async function EventPage({
	params,
}: {
	params: Promise<{ eventId: string }>;
}) {
	const { eventId } = await params;
	const event = await getEvent(eventId);
	if (!event) {
		notFound();
	}
	const typeLabel = eventTypeLabels[event.type];
	const organizerProfileHref =
		event.organizer.handle === "updatenight"
			? null
			: `/people/${event.organizer.handle}`;

	const facts: [string, ReactNode][] = [
		[
			"Starts",
			<LocalTime
				format="event"
				key="starts"
				value={event.startsAt}
				zoneName="long"
			/>,
		],
		[
			"Ends",
			<LocalTime
				format="event"
				key="ends"
				value={event.endsAt}
				zoneName="long"
			/>,
		],
		...eventPlaceFacts(event),
	];
	if (event.prize) {
		facts.push(["Prize", event.prize]);
	}

	return (
		<NetworkLayout
			active="events"
			rightRail={
				<div className="space-y-4">
					<EventActions
						event={event}
						isPast={new Date(event.endsAt).getTime() < Date.now()}
					/>
					<section className={CARD}>
						<h2 className={`${SECTION_TITLE} ${CARD_TEXT} pt-2.5 pb-1.5`}>
							Hosted by
						</h2>
						<div className="flex items-center gap-3 px-2.5 py-2">
							<span className={cn(AVATAR, "size-10 bg-background text-sm")}>
								{event.organizer.name.slice(0, 1).toUpperCase()}
							</span>
							<RowText
								line={`@${event.organizer.handle}`}
								name={event.organizer.name}
							/>
						</div>
						{organizerProfileHref ? (
							<Link className={CARD_ACTION} href={organizerProfileHref}>
								See organizer profile
							</Link>
						) : (
							<p
								className={`${CARD_TEXT} pt-1 pb-2.5 text-[13px] text-foreground/60`}
							>
								Official Update Night challenge
							</p>
						)}
					</section>
				</div>
			}
		>
			<article>
				<nav aria-label="Breadcrumb" className="text-[13px] text-foreground/60">
					<Link className="hover:text-foreground" href="/events">
						Challenges
					</Link>
					<span aria-hidden="true" className="mx-2 text-foreground/25">
						/
					</span>
					{typeLabel}
				</nav>
				<h1 className="mt-6 break-words font-display font-normal text-[44px] text-foreground leading-[0.95] tracking-[-0.01em] sm:text-[60px]">
					{event.title}
				</h1>
				<p className="mt-3 max-w-xl text-[16px] text-foreground/60 leading-relaxed">
					{event.type === "challenge"
						? "Build something for this prompt and share what you learn."
						: "Bring an idea, meet other builders, and spend time making something."}
				</p>

				<div className="mt-8 flex aspect-[16/7] flex-col items-center justify-center rounded-3xl bg-frame">
					<span className="font-display text-[88px] text-frame-ink leading-none sm:text-[128px]">
						<LocalTime format="day" value={event.startsAt} />
					</span>
					<span className="mt-2 text-[14px] text-frame-ink/60">
						<LocalTime format="monthYear" value={event.startsAt} />
					</span>
				</div>

				<div className="mt-10 grid gap-10 md:grid-cols-[minmax(0,1fr)_260px]">
					<section>
						<h2 className={`${SECTION_TITLE} mb-2.5`}>About this event</h2>
						<p className="whitespace-pre-wrap text-[15.5px] text-foreground/70 leading-[1.7]">
							{event.description}
						</p>
					</section>
					<aside aria-label="Facts" className="space-y-5">
						<dl className={`${RULED} divide-y divide-border text-[14px]`}>
							{facts.map(([label, value]) => (
								<div className="px-4 py-3" key={label}>
									<dt className="text-foreground/60">{label}</dt>
									<dd className="mt-0.5 break-words text-foreground">
										{value}
									</dd>
								</div>
							))}
						</dl>
						{event.tags.length > 0 && (
							<div className="flex flex-wrap gap-1.5">
								{event.tags.map((tag) => (
									<span className={TAG} key={tag}>
										{tag}
									</span>
								))}
							</div>
						)}
					</aside>
				</div>
			</article>
		</NetworkLayout>
	);
}
