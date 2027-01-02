import type {
	BuildEvent,
	PublicBuilderProfile,
	ShowcaseProject,
} from "@updatenight/types";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { VerifiedMark } from "@updatenight/ui/components/verified-badge";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { AVATAR } from "@/src/components/gallery/gallery-classes";
import { HoverPreview } from "@/src/components/hover-cards/hover-preview";
import { SubscribeField } from "@/src/components/newsletter/subscribe-field";
import {
	type NewsOutlet,
	type NewsTopic,
	type RailEntry,
	type RailSponsor,
	railEntryLogo,
} from "@/src/lib/home-rail-data";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import { CARD_TEXT, RailSection, ROW, RowText } from "./home-rail-parts";
import {
	MostStarredCard,
	NewsSourcesCard,
	NewsTopicsCard,
	SponsorCard,
} from "./home-rail-widgets";
import { RailLogo } from "./rail-logo";

/** The weekly digest signup, first in the rail while the newsletter is public. */
function DigestSection() {
	return (
		<RailSection href="/newsletter" linkLabel="Past issues" title="Digest">
			<div className={`${CARD_TEXT} pb-2.5`}>
				<p className="text-[13px] text-foreground/60 leading-5">
					The best new tools and news, one email a week.
				</p>
				<SubscribeField
					className="mt-3 max-w-none text-[13px]"
					fieldClassName="h-11 bg-background pl-4"
					source="home-rail"
				/>
			</div>
		</RailSection>
	);
}

/**
 * The right column of the home feed, under the search: the community lists
 * while they hold someone, the newest tools with their logos, the sponsor of
 * the home page (or, while the advertising plans are on, the offer of the
 * place), and the news and directory blocks. The digest signup leads while
 * the newsletter is public. Every block leaves itself out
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
			{isNewsletterPublic() && <DigestSection />}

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
							<span className={cn(AVATAR, "size-9 bg-background text-[13px]")}>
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
								<LocalTime format="day" value={event.startsAt} />
							</span>
							<RowText
								line={
									<LocalTime
										format="shortDateTime"
										value={event.startsAt}
										zoneName="short"
									/>
								}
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
							<RowText
								line={project.tagline}
								mark={
									project.verified && (
										<VerifiedMark
											className="size-3.5"
											domain={project.verified.domain}
										/>
									)
								}
								name={project.title}
							/>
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
