import { ArrowUpRight, Star } from "lucide-react";
import Link from "next/link";
import { SECTION_TITLE } from "@/src/components/gallery/gallery-classes";
import { HoverPreview } from "@/src/components/hover-cards/hover-preview";
import { newsHref } from "@/src/components/news/news-filters";
import { ADS_ENABLED } from "@/src/lib/ads-flag";
import { directoryHref } from "@/src/lib/directory";
import {
	compactCount,
	type NewsOutlet,
	type NewsTopic,
	type RailEntry,
	type RailSponsor,
	railEntryHref,
	railEntryLogo,
	railEntryStars,
} from "@/src/lib/home-rail-data";
import { NEWS_CATEGORY_LABELS } from "@/src/lib/news";
import {
	CARD,
	CARD_ACTION,
	CARD_TEXT,
	CardHeader,
	RailSection,
	ROW,
	RowText,
} from "./home-rail-parts";
import { RailLogo } from "./rail-logo";

/** The page that sells the home page placement. */
const ADVERTISE_HREF = "/advertise";

/**
 * The sponsor of the home page while one is booked and live; otherwise the
 * site's own card that offers the place, linked to the advertise page. With
 * the advertising plans off (ADS_ENABLED), a paid sponsor still shows, but
 * nothing offers the place or links to the plans.
 */
export function SponsorCard({
	adsEnabled = ADS_ENABLED,
	sponsor,
}: {
	adsEnabled?: boolean;
	sponsor: RailSponsor | null;
}) {
	if (!sponsor) {
		if (!adsEnabled) {
			return null;
		}
		return (
			<section className={CARD}>
				<div className={`${CARD_TEXT} pt-2.5`}>
					<p className="text-[12px] text-foreground/60">Sponsor</p>
					<h2 className={`${SECTION_TITLE} mt-0.5`}>
						Advertise on Update Night
					</h2>
					<p className="mt-1 text-[13px] text-foreground/60 leading-5">
						Put your tool in front of developers and technical founders choosing
						AI tools, SDKs and infrastructure.
					</p>
				</div>
				<Link className={CARD_ACTION} href={ADVERTISE_HREF}>
					See plans
				</Link>
			</section>
		);
	}
	return (
		<section className={CARD}>
			{adsEnabled ? (
				<CardHeader
					href={ADVERTISE_HREF}
					linkLabel="Advertise"
					title="Sponsor"
				/>
			) : (
				<div className={`${CARD_TEXT} pt-2.5 pb-1.5`}>
					<h2 className={SECTION_TITLE}>Sponsor</h2>
				</div>
			)}
			<div className={`${CARD_TEXT} pt-1`}>
				<div className="flex items-center gap-3">
					<RailLogo name={sponsor.name} src={sponsor.logo} />
					<span className="min-w-0 flex-1 truncate font-medium text-[13.5px]">
						{sponsor.name}
					</span>
				</div>
				{sponsor.copy && (
					<p className="mt-2 line-clamp-3 text-[13px] text-foreground/60 leading-5">
						{sponsor.copy}
					</p>
				)}
			</div>
			<a
				className={CARD_ACTION}
				href={sponsor.href}
				rel="sponsored noopener noreferrer"
				target="_blank"
			>
				{sponsor.cta}
				<ArrowUpRight aria-hidden="true" className="size-3.5" />
			</a>
		</section>
	);
}

/** This week's kinds of story, most first, each opening the news filtered. */
export function NewsTopicsCard({ topics }: { topics: NewsTopic[] }) {
	if (topics.length === 0) {
		return null;
	}
	return (
		<RailSection href="/news" linkLabel="All news" title="This week in news">
			<div className="flex flex-wrap gap-1.5 px-1 pt-0.5 pb-1">
				{topics.map((topic) => (
					<Link
						className="inline-flex h-8 items-center gap-1.5 rounded-full bg-background px-3 text-[13px] text-foreground/80 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
						href={newsHref(topic.name)}
						key={topic.name}
						// Next.js 16.4.5 loads the filtered news ahead again and again,
						// without end, while such a link is on screen (#703).
						prefetch={false}
					>
						{NEWS_CATEGORY_LABELS[topic.name]}
						<span className="text-foreground/60 tabular-nums">
							{topic.count}
						</span>
					</Link>
				))}
			</div>
		</RailSection>
	);
}

/** The news outlets with the most stories on Update Night. */
export function NewsSourcesCard({ outlets }: { outlets: NewsOutlet[] }) {
	if (outlets.length === 0) {
		return null;
	}
	return (
		<RailSection
			href="/publishers?kind=outlets"
			linkLabel="All sources"
			title="Top news sources"
		>
			{outlets.map((outlet) => (
				<HoverPreview
					className={ROW}
					href={`/publishers/${outlet.slug}`}
					key={outlet.slug}
					side="left"
					target={{ slug: outlet.slug, type: "publisher" }}
				>
					<RailLogo name={outlet.name} src={outlet.logo ?? undefined} />
					<RowText
						line={`${outlet.newsCount} ${outlet.newsCount === 1 ? "story" : "stories"}`}
						name={outlet.name}
					/>
				</HoverPreview>
			))}
		</RailSection>
	);
}

/** The entries of the directory with the most GitHub stars. */
export function MostStarredCard({ entries }: { entries: RailEntry[] }) {
	if (entries.length === 0) {
		return null;
	}
	return (
		<RailSection
			href={directoryHref({ sort: "stars" })}
			linkLabel="View all"
			title="Most starred"
		>
			{entries.map((entry) => {
				const stars = railEntryStars(entry) ?? 0;
				const href = railEntryHref(entry);
				const key = `${entry.kind}:${entry.slug}`;
				const row = (
					<>
						<RailLogo name={entry.name} src={railEntryLogo(entry)} />
						<RowText line={entry.tagline} name={entry.name} />
						<span className="flex h-6 shrink-0 items-center gap-1 rounded-full bg-background px-2 text-[12px] text-foreground/60 tabular-nums">
							<Star aria-hidden="true" className="size-3 fill-current" />
							<span className="sr-only">GitHub stars: </span>
							{compactCount(stars)}
						</span>
					</>
				);
				if (!(href && entry.kind)) {
					return (
						<Link className={ROW} href="/directory" key={key}>
							{row}
						</Link>
					);
				}
				return (
					<HoverPreview
						className={ROW}
						href={href}
						key={key}
						side="left"
						target={{ kind: entry.kind, slug: entry.slug, type: "entry" }}
					>
						{row}
					</HoverPreview>
				);
			})}
		</RailSection>
	);
}
