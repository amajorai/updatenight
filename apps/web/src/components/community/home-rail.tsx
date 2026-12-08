import type {
	BuildEvent,
	PublicBuilderProfile,
	ShowcaseProject,
} from "@updatenight/types";
import Link from "next/link";
import type { ReactNode } from "react";
import {
	AVATAR,
	QUIET_LINK,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { SubscribeField } from "@/src/components/newsletter/subscribe-field";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";

interface ToolItem {
	name: string;
	slug: string;
	tagline: string;
}

const ROW =
	"flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-frame-hover";

const DAY = new Intl.DateTimeFormat("en-SG", { day: "numeric" });
const DAY_MONTH = new Intl.DateTimeFormat("en-SG", {
	day: "numeric",
	month: "short",
});

/** One block of the rail: a soft frame with a title and a link to all. */
function RailSection({
	children,
	href,
	linkLabel,
	title,
}: {
	children: ReactNode;
	href: string;
	linkLabel: string;
	title: string;
}) {
	return (
		<section className="rounded-2xl bg-frame p-4">
			<div className="mb-2 flex items-baseline justify-between gap-3 px-2">
				<h2 className={SECTION_TITLE}>{title}</h2>
				<Link className={QUIET_LINK} href={href}>
					{linkLabel}
				</Link>
			</div>
			{children}
		</section>
	);
}

/** Name and one line under it, for a row of the rail. */
function RowText({ line, name }: { line: string; name: string }) {
	return (
		<span className="min-w-0 flex-1">
			<span className="block truncate font-medium text-[13.5px]">{name}</span>
			<span className="mt-0.5 block truncate text-[12px] text-foreground/50">
				{line}
			</span>
		</span>
	);
}

/** The weekly digest signup, first in the rail. */
function DigestSection() {
	return (
		<RailSection href="/newsletter" linkLabel="Past issues" title="Digest">
			<p className="px-2 text-[13px] text-foreground/55 leading-relaxed">
				The best new tools and news, one short email a week.
			</p>
			<SubscribeField
				className="mt-3 max-w-none text-[13.5px]"
				fieldClassName="h-11 bg-background pl-4"
				source="home-rail"
			/>
		</RailSection>
	);
}

/**
 * The right rail of the home feed. The digest signup shows only while the
 * newsletter is public; with nothing to list the rail renders nothing.
 */
export function HomeRail({
	events,
	profiles,
	projects,
	tools,
}: {
	events: BuildEvent[];
	profiles: PublicBuilderProfile[];
	projects: ShowcaseProject[];
	tools: ToolItem[];
}) {
	const digest = isNewsletterPublic();
	const listed =
		profiles.length + events.length + tools.length + projects.length > 0;
	if (!(digest || listed)) {
		return null;
	}
	return (
		<div className="space-y-4">
			{digest && <DigestSection />}

			{profiles.length > 0 && (
				<RailSection href="/talent" linkLabel="View all" title="People">
					{profiles.slice(0, 3).map((profile) => (
						<Link
							className={ROW}
							href={`/people/${profile.handle}`}
							key={profile.handle}
						>
							<span className={`${AVATAR} size-9 bg-background text-[13px]`}>
								{profile.displayName.slice(0, 1).toUpperCase()}
							</span>
							<RowText
								line={profile.headline || "Software builder"}
								name={profile.displayName}
							/>
						</Link>
					))}
				</RailSection>
			)}

			{events.length > 0 && (
				<RailSection href="/events" linkLabel="View all" title="Challenges">
					{events.slice(0, 2).map((event) => (
						<Link className={ROW} href={`/events/${event.id}`} key={event.id}>
							<span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-background font-medium text-[15px] leading-none">
								{DAY.format(new Date(event.startsAt))}
							</span>
							<RowText
								line={DAY_MONTH.format(new Date(event.startsAt))}
								name={event.title}
							/>
						</Link>
					))}
				</RailSection>
			)}

			{(tools.length > 0 || projects.length > 0) && (
				<RailSection href="/directory" linkLabel="Browse all" title="Tools">
					{tools.slice(0, 4).map((tool) => (
						<Link className={ROW} href={`/tools/${tool.slug}`} key={tool.slug}>
							<RowText line={tool.tagline} name={tool.name} />
						</Link>
					))}
					{projects.slice(0, 1).map((project) => (
						<Link
							className={ROW}
							href={`/projects/${project.id}`}
							key={project.id}
						>
							<RowText line={project.tagline} name={project.title} />
						</Link>
					))}
				</RailSection>
			)}
		</div>
	);
}
