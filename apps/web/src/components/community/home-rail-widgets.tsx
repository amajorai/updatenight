import { ArrowUpRight, Star } from "lucide-react";
import Link from "next/link";
import {
	QUIET_LINK,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { newsHref } from "@/src/components/news/news-filters";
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
import { RailSection, ROW, RowText } from "./home-rail-parts";
import { RailLogo } from "./rail-logo";

/** The one action of a card, as a small pill on the frame. */
const CARD_ACTION =
	"mt-3 inline-flex h-8 items-center gap-1 rounded-full bg-background px-3.5 font-medium text-[13px] text-foreground outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring";

/** The page that sells the home page placement. */
const ADVERTISE_HREF = "/advertise";

/**
 * The sponsor of the home page while one is booked and live; otherwise the
 * site's own card that offers the place, linked to the advertise page.
 */
export function SponsorCard({ sponsor }: { sponsor: RailSponsor | null }) {
	if (!sponsor) {
		return (
			<section className="rounded-2xl bg-frame p-4">
				<div className="px-2">
					<p className="text-[12px] text-foreground/50">Sponsor</p>
					<h2 className={`${SECTION_TITLE} mt-1`}>Advertise on Update Night</h2>
					<p className="mt-1 text-[13px] text-foreground/60 leading-5">
						Put your tool in front of developers and technical founders choosing
						AI tools, SDKs and infrastructure.
					</p>
					<Link className={CARD_ACTION} href={ADVERTISE_HREF}>
						See plans
					</Link>
				</div>
			</section>
		);
	}
	return (
		<section className="rounded-2xl bg-frame p-4">
			<div className="mb-2 flex items-baseline justify-between gap-3 px-2">
				<h2 className={SECTION_TITLE}>Sponsor</h2>
				<Link className={QUIET_LINK} href={ADVERTISE_HREF}>
					Advertise
				</Link>
			</div>
			<div className="px-2">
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
				<a
					className={CARD_ACTION}
					href={sponsor.href}
					rel="sponsored noopener noreferrer"
					target="_blank"
				>
					{sponsor.cta}
					<ArrowUpRight aria-hidden="true" className="size-3.5" />
				</a>
			</div>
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
			<div className="flex flex-wrap gap-1.5 px-2 pb-1">
				{topics.map((topic) => (
					<Link
						className="inline-flex h-8 items-center gap-1.5 rounded-full bg-background px-3 text-[13px] text-foreground/80 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
						href={newsHref(topic.name)}
						key={topic.name}
					>
						{NEWS_CATEGORY_LABELS[topic.name]}
						<span className="text-foreground/40 tabular-nums">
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
				<Link
					className={ROW}
					href={`/publishers/${outlet.slug}`}
					key={outlet.slug}
				>
					<RailLogo name={outlet.name} src={outlet.logo ?? undefined} />
					<RowText
						line={`${outlet.newsCount} ${outlet.newsCount === 1 ? "story" : "stories"}`}
						name={outlet.name}
					/>
				</Link>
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
				return (
					<Link
						className={ROW}
						href={railEntryHref(entry) ?? "/directory"}
						key={`${entry.kind}:${entry.slug}`}
					>
						<RailLogo name={entry.name} src={railEntryLogo(entry)} />
						<RowText line={entry.tagline} name={entry.name} />
						<span className="flex shrink-0 items-center gap-1 text-[12px] text-foreground/50 tabular-nums">
							<Star aria-hidden="true" className="size-3" />
							<span className="sr-only">GitHub stars: </span>
							{compactCount(stars)}
						</span>
					</Link>
				);
			})}
		</RailSection>
	);
}
