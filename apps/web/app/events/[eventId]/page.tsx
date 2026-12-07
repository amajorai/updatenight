import type { BuildEvent } from "@updatenight/types";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventActions } from "@/src/components/community/event-actions";
import {
	AVATAR,
	EYEBROW,
	QUIET_LINK,
	RULED,
	SECTION_TITLE,
	TAG,
} from "@/src/components/gallery/gallery-classes";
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

	const facts: [string, string][] = [
		["Starts", dateLabel(event.startsAt)],
		["Ends", dateLabel(event.endsAt)],
		["Format", event.mode === "online" ? "Online" : event.location],
	];
	if (event.prize) {
		facts.push(["Prize", event.prize]);
	}
	const startsAt = new Date(event.startsAt);

	return (
		<NetworkLayout
			active="events"
			rightRail={
				<div className="space-y-4">
					<EventActions
						event={event}
						isPast={new Date(event.endsAt).getTime() < Date.now()}
					/>
					<section className="rounded-2xl bg-frame p-5">
						<p className={EYEBROW}>Hosted by</p>
						<div className="mt-3 flex items-center gap-3">
							<span className={`${AVATAR} size-10 bg-background text-sm`}>
								{event.organizer.name.slice(0, 1).toUpperCase()}
							</span>
							<span className="min-w-0">
								<span className="block truncate font-medium text-[14px]">
									{event.organizer.name}
								</span>
								<span className="mt-0.5 block truncate text-[12.5px] text-foreground/45">
									@{event.organizer.handle}
								</span>
							</span>
						</div>
						{organizerProfileHref ? (
							<Link
								className={`${QUIET_LINK} mt-4`}
								href={organizerProfileHref}
							>
								See organizer profile
							</Link>
						) : (
							<p className="mt-4 text-[13px] text-foreground/45">
								Official Update Night challenge
							</p>
						)}
					</section>
				</div>
			}
		>
			<article>
				<nav aria-label="Breadcrumb" className="text-[13px] text-foreground/45">
					<Link className="hover:text-foreground" href="/events">
						Challenges
					</Link>
					<span aria-hidden="true" className="mx-2 text-foreground/25">
						/
					</span>
					{typeLabel}
				</nav>
				<h1 className="mt-6 break-words font-medium text-[32px] text-foreground leading-[1.04] tracking-[-0.035em] sm:text-[44px]">
					{event.title}
				</h1>
				<p className="mt-3 max-w-xl text-[16px] text-foreground/60 leading-relaxed">
					{event.type === "challenge"
						? "Build something for this prompt and share what you learn."
						: "Bring an idea, meet other builders, and spend time making something."}
				</p>

				<div className="mt-8 flex aspect-[16/7] flex-col items-center justify-center rounded-3xl bg-frame">
					<span className="font-medium text-[72px] text-frame-ink leading-none tracking-[-0.05em] sm:text-[104px]">
						{startsAt.toLocaleDateString("en-SG", { day: "numeric" })}
					</span>
					<span className="mt-2 text-[14px] text-frame-ink/60">
						{startsAt.toLocaleDateString("en-SG", {
							month: "long",
							year: "numeric",
						})}
					</span>
				</div>

				<div className="mt-10 grid gap-10 md:grid-cols-[minmax(0,1fr)_260px]">
					<section>
						<h2 className={`${SECTION_TITLE} mb-2.5`}>About this event</h2>
						<p className="whitespace-pre-wrap text-[15.5px] text-foreground/70 leading-[1.7]">
							{event.description}
						</p>
					</section>
					<aside className="space-y-5">
						<dl className={`${RULED} divide-y divide-border text-[14px]`}>
							{facts.map(([label, value]) => (
								<div className="px-4 py-3" key={label}>
									<dt className="text-foreground/50">{label}</dt>
									<dd className="mt-0.5 text-foreground">{value}</dd>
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
