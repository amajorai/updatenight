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
import {
	fetchAlternatives,
	fetchEntryNews,
	fetchPublisherEntries,
} from "@/src/lib/seo/landings-data";
import { outboundRel } from "@/src/lib/seo/links";
import { LandingEntryGrid } from "./landing-pages";

/** The most entries each block of an entry page links to: two rows of three. */
const ENTRY_LINKS_LIMIT = 6;

/** The cards of a block: up to three across, in the column of an entry page. */
const LINKS_GRID =
	"grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3";

interface EntryLinksProps {
	entry: {
		_id: string;
		brand?: { name: string; slug: string } | null;
		name: string;
		slug: string;
	};
	kind: LandingKind;
}

function compareLabel(name: string, count: number): string {
	return `Compare ${name} with ${count === 1 ? "its alternative" : `${count} alternatives`}`;
}

async function settled<T>(promise: Promise<T>, fallback: T): Promise<T> {
	try {
		return await promise;
	} catch {
		return fallback;
	}
}

/**
 * Internal links at the foot of a tool, skill or MCP page: alternatives (with
 * a link to the full alternatives page), more from the same publisher and
 * news that name the entry. The category chips at the top of the page link
 * the category landings. Rendered on the server, so the links are in the
 * HTML. A block without data is left out, and a failing API leaves the whole
 * section out instead of breaking the page.
 */
export async function EntryLinks({ entry, kind }: EntryLinksProps) {
	const [alternatives, publisherEntries, news] = await Promise.all([
		settled(fetchAlternatives(kind, entry.slug), null),
		entry.brand
			? settled(fetchPublisherEntries(entry.brand.slug, kind, entry.slug), [])
			: Promise.resolve([]),
		settled(fetchEntryNews(entry._id), []),
	]);
	const alternativeItems = (alternatives?.items ?? []).slice(
		0,
		ENTRY_LINKS_LIMIT
	);
	const fromPublisher = publisherEntries.slice(0, ENTRY_LINKS_LIMIT);
	const hasAny =
		alternativeItems.length > 0 || fromPublisher.length > 0 || news.length > 0;
	if (!hasAny) {
		return null;
	}

	return (
		<aside
			aria-label={`More around ${entry.name}`}
			className="mt-14 space-y-12"
		>
			{alternativeItems.length > 0 && (
				<section>
					<div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
						<h2 className={SECTION_TITLE}>Alternatives to {entry.name}</h2>
						<Link
							className={QUIET_LINK}
							href={alternativesPath(kind, entry.slug)}
						>
							{compareLabel(entry.name, alternatives?.count ?? 0)}
							<ArrowRight aria-hidden="true" className="size-3.5" />
						</Link>
					</div>
					<LandingEntryGrid
						className={LINKS_GRID}
						items={alternativeItems}
						kind={kind}
					/>
				</section>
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
									<span className="text-[13px] text-foreground/50">
										{" "}
										(<OutletLink story={item} />)
									</span>
								)}
								{item.id && item.postedAt && (
									<Link
										className="ml-1.5 rounded-sm text-[13px] text-foreground/50 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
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
