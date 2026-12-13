import type { BuildEvent } from "@updatenight/types";
import { MediaPill } from "@updatenight/ui/components/entry-card-media";
import { MapPin, Trophy, Users } from "lucide-react";
import Link from "next/link";
import { EventJoinedCount } from "@/src/components/community/event-actions";

const eventTypeLabels = {
	challenge: "Build challenge",
	hackathon: "Hackathon",
	meetup: "Event",
} as const;

/**
 * A challenge in the grid. Events have no picture of their own, so the date
 * stands in for it: the day in the display serif inside the soft frame.
 */
export function EventCard({ event }: { event: BuildEvent }) {
	const startsAt = new Date(event.startsAt);
	const day = startsAt.toLocaleDateString("en-SG", { day: "numeric" });
	const month = startsAt.toLocaleDateString("en-SG", { month: "long" });
	const time = startsAt.toLocaleTimeString("en-SG", {
		hour: "numeric",
		minute: "2-digit",
	});
	const eventHref = `/events/${event.id}`;
	const organizerProfileHref =
		event.organizer.handle === "updatenight"
			? null
			: `/people/${event.organizer.handle}`;

	return (
		<article className="group/event relative flex flex-col">
			<div className="relative flex aspect-[16/9] flex-col items-center justify-center rounded-2xl bg-frame transition-colors duration-300 group-hover/event:bg-frame-hover">
				<span className="font-display text-[72px] text-frame-ink leading-none sm:text-[88px]">
					{day}
				</span>
				<span className="mt-2 text-[13px] text-frame-ink/60">
					{month} · {time}
				</span>
				<span className="pointer-events-none absolute top-3 left-3">
					<MediaPill>{eventTypeLabels[event.type]}</MediaPill>
				</span>
			</div>
			<h3 className="mt-3 px-0.5 font-medium text-[15.5px] text-foreground leading-snug tracking-[-0.01em]">
				<Link
					className="outline-none after:absolute after:inset-0 after:rounded-2xl hover:underline focus-visible:after:ring-2 focus-visible:after:ring-ring"
					href={eventHref}
				>
					{event.title}
				</Link>
			</h3>
			<p className="mt-1.5 line-clamp-2 px-0.5 text-[13.5px] text-foreground/55 leading-relaxed">
				{event.description}
			</p>
			<div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-0.5 text-[12.5px] text-foreground/50">
				<span className="inline-flex items-center gap-1.5">
					{event.mode === "online" ? (
						<Users aria-hidden="true" className="size-3.5" />
					) : (
						<MapPin aria-hidden="true" className="size-3.5" />
					)}
					{event.mode === "online" ? "Online" : event.location}
				</span>
				{event.prize && (
					<span className="inline-flex items-center gap-1.5">
						<Trophy aria-hidden="true" className="size-3.5" />
						{event.prize}
					</span>
				)}
				<span className="inline-flex items-center gap-1.5">
					<Users aria-hidden="true" className="size-3.5" />
					<EventJoinedCount count={event.participantCount} id={event.id} />
				</span>
			</div>
			<p className="relative mt-2 truncate px-0.5 text-[12.5px] text-foreground/45">
				{organizerProfileHref ? (
					<Link className="hover:text-foreground" href={organizerProfileHref}>
						Hosted by {event.organizer.name}
					</Link>
				) : (
					"Official Update Night event"
				)}
			</p>
		</article>
	);
}
