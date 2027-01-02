import {
	alternativesPath,
	type LandingKind,
} from "@updatenight/types/landings";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import {
	QUIET_LINK,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { OutletLink, outletName } from "@/src/components/news/outlet-link";
import { TimeAgo } from "@/src/components/time-ago";
import { newsItemPath } from "@/src/lib/news";
import { publisherHref } from "@/src/lib/publisher-counts";
import { type EntryWordsInput, entrySummary } from "@/src/lib/seo/entry-words";
import { LANDING_LABELS } from "@/src/lib/seo/landings";
import {
	fetchAlternatives,
	fetchEntryNews,
	fetchPublisherEntries,
} from "@/src/lib/seo/landings-data";
import { outboundRel } from "@/src/lib/seo/links";
import { ComparisonLinks } from "./comparison-links";
import { LandingEntryGrid } from "./landing-cards";

/** The most entries each block of an entry page links to: two rows of three. */
const ENTRY_LINKS_LIMIT = 6;

/** The closest alternatives the summary names. */
const CLOSEST_NAMES = 3;

/** The cards of a block: up to three across, in the column of an entry page. */
const LINKS_GRID =
	"grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3";

interface EntryLinksProps {
	entry: EntryWordsInput & {
		_id: string;
		brand?: { name: string; slug: string } | null;
		slug: string;
	};
	kind: LandingKind;
}

async function settled<T>(promise: Promise<T>, fallback: T): Promise<T> {
	try {
		return await promise;
	} catch {
		return fallback;
	}
}

/**
 * The foot of a tool, skill or MCP page: its facts in a few sentences, its
 * alternatives (with a link to the full alternatives page), its comparisons,
 * more from the same publisher and news that name the entry. With too few
 * close matches for an alternatives page it shows similar entries and says
 * so. The category chips at the top of the page link the category landings.
 * Rendered on the server, so the links are in the HTML. A block without data
 * is left out, so a failing API never breaks the page.
 */
export async function EntryLinks({ entry, kind }: EntryLinksProps) {
	const [alternatives, publisherEntries, news] = await Promise.all([
		settled(fetchAlternatives(kind, entry.slug), null),
		entry.brand
			? settled(fetchPublisherEntries(entry.brand.slug, kind, entry.slug), [])
			: Promise.resolve([]),
		settled(fetchEntryNews(entry._id), []),
	]);
	const hasAlternatives = alternatives?.indexable === true;
	const near = (
		hasAlternatives
			? alternatives.items
			: [...(alternatives?.items ?? []), ...(alternatives?.similar ?? [])]
	).slice(0, ENTRY_LINKS_LIMIT);
	const closest = hasAlternatives
		? near.slice(0, CLOSEST_NAMES).map((item) => item.name)
		: [];
	const fromPublisher = publisherEntries.slice(0, ENTRY_LINKS_LIMIT);

	return (
		<aside
			aria-label={`More around ${entry.name}`}
			className="mt-14 space-y-12"
		>
			<section>
				<h2 className={SECTION_TITLE}>{entry.name} in short</h2>
				<p className="mt-2.5 break-words text-[15.5px] text-foreground/70 leading-[1.7]">
					{entrySummary(kind, entry, closest)}
				</p>
			</section>

			{near.length > 0 && (
				<section>
					<div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
						<h2 className={SECTION_TITLE}>
							{hasAlternatives
								? `Alternatives to ${entry.name}`
								: `Similar ${LANDING_LABELS[kind].plural}`}
						</h2>
						{hasAlternatives && (
							<Link
								className={QUIET_LINK}
								href={alternativesPath(kind, entry.slug)}
							>
								Compare {entry.name} with {alternatives.count} alternatives
								<ArrowRight aria-hidden="true" className="size-3.5" />
							</Link>
						)}
					</div>
					<LandingEntryGrid className={LINKS_GRID} items={near} kind={kind} />
				</section>
			)}

			{kind === "tool" && (
				<ComparisonLinks
					slugs={[entry.slug]}
					title={`${entry.name} against one other tool`}
				/>
			)}

			{entry.brand && fromPublisher.length > 0 && (
				<section>
					<div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
						<h2 className={SECTION_TITLE}>More from {entry.brand.name}</h2>
						<Link className={QUIET_LINK} href={publisherHref(entry.brand.slug)}>
							Everything by {entry.brand.name}
							<ArrowRight aria-hidden="true" className="size-3.5" />
						</Link>
					</div>
					<LandingEntryGrid
						className={LINKS_GRID}
						items={fromPublisher}
						kind={kind}
					/>
				</section>
			)}

			{news.length > 0 && (
				<section>
					<h2 className={SECTION_TITLE}>{entry.name} in the news</h2>
					<ul className="mt-3 rounded-[22px] bg-frame p-1.5">
						{news.map((item) => (
							<li
								className="rounded-2xl px-3 py-2.5 text-[14px] transition-colors hover:bg-frame-hover"
								key={item.sourceUrl}
							>
								<a
									className="text-foreground hover:underline"
									href={item.sourceUrl}
									rel={outboundRel()}
									target="_blank"
								>
									{item.title}
								</a>
								{outletName(item) && (
									<span className="text-[13px] text-foreground/60">
										{" "}
										(<OutletLink story={item} />)
									</span>
								)}
								{item.id && item.postedAt && (
									<Link
										className="ml-1.5 rounded-sm text-[13px] text-foreground/60 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
										href={newsItemPath(item.id)}
										prefetch={false}
									>
										<TimeAgo className="cursor-pointer" value={item.postedAt} />
										<span className="sr-only"> on Update Night</span>
									</Link>
								)}
							</li>
						))}
					</ul>
				</section>
			)}
		</aside>
	);
}
