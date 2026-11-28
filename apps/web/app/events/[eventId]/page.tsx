import type { BuildEvent } from "@updatenight/types";
import {
	ArrowLeft,
	ArrowUpRight,
	CalendarDays,
	MapPin,
	Trophy,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventActions } from "@/src/components/community/event-actions";
import { NetworkLayout } from "@/src/components/network-layout";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Community event",
};

const eventTypeLabels = {
	challenge: "Build challenge",
	hackathon: "Hackathon",
	meetup: "Community event",
} as const;

async function getEvent(eventId: string): Promise<BuildEvent | null> {
	try {
		return await serverFetch<BuildEvent>(`/api/community/events/${eventId}`);
	} catch {
		return null;
	}
}

function dateLabel(value: string): string {
	return new Date(value).toLocaleString("en-SG", {
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
		month: "long",
		weekday: "long",
	});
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

	return (
		<NetworkLayout
			active="events"
			rightRail={
				<div className="space-y-4">
					<EventActions
						event={event}
						isPast={new Date(event.endsAt).getTime() < Date.now()}
					/>
					<section className="rounded-2xl border border-border/70 bg-card p-4">
						<p className="font-medium text-[10px] text-foreground/40 uppercase tracking-[0.12em]">
							Hosted by
						</p>
						{organizerProfileHref ? (
							<Link
								className="mt-3 flex items-center gap-2.5"
								href={organizerProfileHref}
							>
								<span className="flex size-10 items-center justify-center rounded-full bg-foreground/7 font-semibold text-foreground/65 text-xs">
									{event.organizer.name.slice(0, 1).toUpperCase()}
								</span>
								<span className="min-w-0">
									<span className="block truncate font-semibold text-sm">
										{event.organizer.name}
									</span>
									<span className="mt-0.5 block truncate text-foreground/45 text-xs">
										@{event.organizer.handle}
									</span>
								</span>
							</Link>
						) : (
							<div className="mt-3 flex items-center gap-2.5">
								<span className="flex size-10 items-center justify-center rounded-full bg-foreground/7 font-semibold text-foreground/65 text-xs">
									{event.organizer.name.slice(0, 1).toUpperCase()}
								</span>
								<span className="min-w-0">
									<span className="block truncate font-semibold text-sm">
										{event.organizer.name}
									</span>
									<span className="mt-0.5 block truncate text-foreground/45 text-xs">
										@{event.organizer.handle}
									</span>
								</span>
							</div>
						)}
						{organizerProfileHref ? (
							<Link
								className="mt-3 inline-flex items-center gap-1 font-semibold text-xs hover:underline"
								href={organizerProfileHref}
							>
								See organizer profile <ArrowUpRight className="size-3.5" />
							</Link>
						) : (
							<p className="mt-3 text-foreground/45 text-xs">
								Official Update Night challenge
							</p>
						)}
					</section>
				</div>
			}
		>
			<div>
				<Link
					className="mb-4 inline-flex items-center gap-1.5 text-foreground/45 text-xs transition-colors hover:text-foreground"
					href="/events"
				>
					<ArrowLeft className="size-3.5" />
					All challenges and events
				</Link>
				<article className="rounded-2xl border border-border/70 bg-card p-5 sm:p-7">
					<span className="inline-flex rounded-full bg-foreground/6 px-2.5 py-1 font-medium text-[10px] text-foreground/60">
						{typeLabel}
					</span>
					<h1 className="mt-4 font-semibold text-3xl tracking-[-0.04em] sm:text-4xl">
						{event.title}
					</h1>
					<p className="mt-2 text-base text-foreground/55 leading-relaxed">
						{event.type === "challenge"
							? "Build something for this prompt and share what you learn."
							: "Bring an idea, meet other builders, and spend time making something."}
					</p>
					<div className="mt-6 space-y-3 rounded-xl bg-foreground/[0.035] p-4">
						<p className="flex items-start gap-2.5 text-sm">
							<CalendarDays className="mt-0.5 size-4 shrink-0 text-foreground/45" />
							<span>
								<span className="block font-medium">Starts</span>
								<span className="mt-1 block text-foreground/55 text-xs">
									{dateLabel(event.startsAt)}
								</span>
							</span>
						</p>
						<p className="flex items-start gap-2.5 text-sm">
							<CalendarDays className="mt-0.5 size-4 shrink-0 text-foreground/45" />
							<span>
								<span className="block font-medium">Ends</span>
								<span className="mt-1 block text-foreground/55 text-xs">
									{dateLabel(event.endsAt)}
								</span>
							</span>
						</p>
						<p className="flex items-start gap-2.5 text-sm">
							<MapPin className="mt-0.5 size-4 shrink-0 text-foreground/45" />
							<span>
								<span className="block font-medium">Format</span>
								<span className="mt-1 block text-foreground/55 text-xs">
									{event.mode === "online" ? "Online" : event.location}
								</span>
							</span>
						</p>
						{event.prize && (
							<p className="flex items-start gap-2.5 text-sm">
								<Trophy className="mt-0.5 size-4 shrink-0 text-foreground/45" />
								<span>
									<span className="block font-medium">Prize</span>
									<span className="mt-1 block text-foreground/55 text-xs">
										{event.prize}
									</span>
								</span>
							</p>
						)}
					</div>
					<div className="mt-7">
						<h2 className="font-semibold text-base">About this event</h2>
						<p className="mt-3 whitespace-pre-wrap text-foreground/65 text-sm leading-relaxed">
							{event.description}
						</p>
					</div>
					{event.tags.length > 0 && (
						<div className="mt-5 flex flex-wrap gap-2">
							{event.tags.map((tag) => (
								<span
									className="rounded-full border border-border px-3 py-1.5 text-foreground/55 text-xs"
									key={tag}
								>
									{tag}
								</span>
							))}
						</div>
					)}
				</article>
			</div>
		</NetworkLayout>
	);
}
