import type {
	BuildEvent,
	PublicBuilderProfile,
	ShowcaseProject,
} from "@updatenight/types";
import Link from "next/link";
import { AVATAR } from "@/src/components/gallery/gallery-classes";
import { HoverPreview } from "@/src/components/hover-cards/hover-preview";
import {
	type NewsOutlet,
	type NewsTopic,
	type RailEntry,
	type RailSponsor,
	railEntryLogo,
} from "@/src/lib/home-rail-data";
import { RailSection, ROW, RowText } from "./home-rail-parts";
import {
	MostStarredCard,
	NewsSourcesCard,
	NewsTopicsCard,
	SponsorCard,
} from "./home-rail-widgets";
import { RailLogo } from "./rail-logo";

const DAY = new Intl.DateTimeFormat("en-SG", { day: "numeric" });
const DAY_MONTH = new Intl.DateTimeFormat("en-SG", {
	day: "numeric",
	month: "short",
});

/**
 * The right column of the home feed, under the search: the community lists
 * while they hold someone, the newest tools with their logos, the sponsor of
 * the home page (or, while the advertising plans are on, the offer of the
 * place), and the news and directory blocks. Every block leaves itself out
 * when it has nothing to show.
 */
export function HomeRail({
	events,
	outlets,
	profiles,
	projects,
	sponsor,
	starred,
	tools,
	topics,
}: {
	events: BuildEvent[];
	outlets: NewsOutlet[];
	profiles: PublicBuilderProfile[];
	projects: ShowcaseProject[];
	sponsor: RailSponsor | null;
	starred: RailEntry[];
	tools: RailEntry[];
	topics: NewsTopic[];
}) {
	return (
		<div className="space-y-4">
			{profiles.length > 0 && (
				<RailSection href="/talent" linkLabel="View all" title="People">
					{profiles.slice(0, 3).map((profile) => (
						<HoverPreview
							className={ROW}
							href={`/people/${profile.handle}`}
							key={profile.handle}
							side="left"
							target={{ handle: profile.handle, type: "person" }}
						>
							<span className={`${AVATAR} size-9 bg-background text-[13px]`}>
								{profile.displayName.slice(0, 1).toUpperCase()}
							</span>
							<RowText
								line={profile.headline || "Software builder"}
								name={profile.displayName}
							/>
						</HoverPreview>
					))}
				</RailSection>
			)}

			{events.length > 0 && (
				<RailSection href="/events" linkLabel="View all" title="Challenges">
					{events.slice(0, 2).map((event) => (
						<Link className={ROW} href={`/events/${event.id}`} key={event.id}>
							<span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-background font-display text-[18px] leading-none">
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
						<HoverPreview
							className={ROW}
							href={`/tools/${tool.slug}`}
							key={tool.slug}
							side="left"
							target={{ kind: "tool", slug: tool.slug, type: "entry" }}
						>
							<RailLogo name={tool.name} src={railEntryLogo(tool)} />
							<RowText line={tool.tagline} name={tool.name} />
						</HoverPreview>
					))}
					{projects.slice(0, 1).map((project) => (
						<Link
							className={ROW}
							href={`/projects/${project.id}`}
							key={project.id}
						>
							<RailLogo name={project.title} />
							<RowText line={project.tagline} name={project.title} />
						</Link>
					))}
				</RailSection>
			)}

			<SponsorCard sponsor={sponsor} />
			<NewsTopicsCard topics={topics} />
			<NewsSourcesCard outlets={outlets} />
			<MostStarredCard entries={starred} />
		</div>
	);
}
