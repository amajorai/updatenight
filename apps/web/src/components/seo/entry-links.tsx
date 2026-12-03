import {
	alternativesPath,
	type LandingKind,
} from "@updatenight/types/landings";
import Link from "next/link";
import { OutletLink, outletName } from "@/src/components/news/outlet-link";
import { publisherHref } from "@/src/lib/publisher-counts";
import {
	fetchAlternatives,
	fetchEntryNews,
	fetchPublisherEntries,
} from "@/src/lib/seo/landings-data";
import { outboundRel } from "@/src/lib/seo/links";
import { LandingEntryList } from "./landing-pages";

/** The most entries each block of an entry page links to. */
const ENTRY_LINKS_LIMIT = 5;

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
			className="mt-10 space-y-8 border-foreground/10 border-t pt-8"
		>
			{alternativeItems.length > 0 && (
				<section>
					<h2 className="mb-2 font-medium text-base text-foreground">
						Alternatives to {entry.name}
					</h2>
					<LandingEntryList items={alternativeItems} kind={kind} />
					<Link
						className="mt-2 inline-block text-foreground/70 text-sm hover:text-foreground hover:underline"
						href={alternativesPath(kind, entry.slug)}
					>
						{compareLabel(entry.name, alternatives?.count ?? 0)}
					</Link>
				</section>
			)}

			{entry.brand && fromPublisher.length > 0 && (
				<section>
					<h2 className="mb-2 font-medium text-base text-foreground">
						More from {entry.brand.name}
					</h2>
					<LandingEntryList items={fromPublisher} kind={kind} />
					<Link
						className="mt-2 inline-block text-foreground/70 text-sm hover:text-foreground hover:underline"
						href={publisherHref(entry.brand.slug)}
					>
						Everything by {entry.brand.name}
					</Link>
				</section>
			)}

			{news.length > 0 && (
				<section>
					<h2 className="mb-2 font-medium text-base text-foreground">
						{entry.name} in the news
					</h2>
					<ul className="space-y-2">
						{news.map((item) => (
							<li className="text-sm" key={item.sourceUrl}>
								<a
									className="text-foreground hover:underline"
									href={item.sourceUrl}
									rel={outboundRel()}
									target="_blank"
								>
									{item.title}
								</a>
								{outletName(item) && (
									<span className="text-foreground/50">
										{" "}
										(<OutletLink story={item} />)
									</span>
								)}
							</li>
						))}
					</ul>
				</section>
			)}
		</aside>
	);
}
