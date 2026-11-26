import type { BuildEvent } from "@updatenight/types";
import {
	ArrowUpRight,
	CalendarDays,
	MapPin,
	Trophy,
	Users,
} from "lucide-react";
import Link from "next/link";

const eventTypeLabels = {
	challenge: "Build challenge",
	hackathon: "Hackathon",
	meetup: "Event",
} as const;

const eventTypeStyles = {
	challenge: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
	hackathon: "bg-orange-500/10 text-orange-700 dark:text-orange-300",
	meetup: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
} as const;

export function EventCard({ event }: { event: BuildEvent }) {
	const startsAt = new Date(event.startsAt);
	const date = startsAt.toLocaleDateString("en-SG", {
		day: "numeric",
		month: "short",
	});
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
		<article className="rounded-2xl border border-border/70 bg-card p-5 transition-colors hover:border-foreground/20">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<span
					className={
						"rounded-full px-2.5 py-1 font-medium text-[10px]" +
						eventTypeStyles[event.type]
					}
				>
					{eventTypeLabels[event.type]}
				</span>
				<span className="inline-flex items-center gap-1.5 text-foreground/45 text-xs">
					<CalendarDays className="size-3.5" />
					{date} · {time}
				</span>
			</div>
			<Link
				className="mt-4 block font-semibold text-lg tracking-tight hover:underline"
				href={eventHref}
			>
				{event.title}
			</Link>
			<p className="mt-2 line-clamp-3 text-foreground/55 text-sm leading-relaxed">
				{event.description}
			</p>
			<div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-foreground/45 text-xs">
				<span className="inline-flex items-center gap-1.5">
					{event.mode === "online" ? (
						<Users className="size-3.5" />
					) : (
						<MapPin className="size-3.5" />
					)}
					{event.mode === "online" ? "Online" : event.location}
				</span>
				{event.prize && (
					<span className="inline-flex items-center gap-1.5">
						<Trophy className="size-3.5" />
						{event.prize}
					</span>
				)}
				<span className="inline-flex items-center gap-1.5">
					<Users className="size-3.5" />
					{event.participantCount} joined
				</span>
			</div>
			<div className="mt-5 flex items-center justify-between gap-3 border-border/60 border-t pt-4">
				{organizerProfileHref ? (
					<Link
						className="min-w-0 truncate text-foreground/50 text-xs hover:text-foreground"
						href={organizerProfileHref}
					>
						Hosted by {event.organizer.name}
					</Link>
				) : (
					<span className="min-w-0 truncate text-foreground/50 text-xs">
						Official Update Night event
					</span>
				)}
				<Link
					className="inline-flex shrink-0 items-center gap-1 font-semibold text-xs hover:underline"
					href={eventHref}
				>
					Details <ArrowUpRight className="size-3.5" />
				</Link>
			</div>
		</article>
	);
}
