import type { CatalogEntryKind } from "@updatenight/types";
import { entryLogoSrc } from "@updatenight/ui/lib/entry-logo";
import { entryGithub, entryHref, entryOwnLogo } from "@/src/lib/catalog-entry";
import { NEWS_CATEGORY_LABELS } from "@/src/lib/news";

/**
 * What the right column of the home feed reads beyond the community lists:
 * the paid sponsor of the home page, the news sources with the most stories,
 * the most starred entries of the directory and this week's kinds of story.
 * Every block comes from a public list of the API and is left out when its
 * list is empty; nothing here is ever made up.
 */

/** A catalog entry as the list API answers it, with what a rail row needs. */
export interface RailEntry {
	_id?: string;
	brand?: { logo?: string | null } | null;
	componentLibrarySlug?: string;
	componentSlug?: string;
	github?: { stars?: unknown } | null;
	kind?: string;
	logo?: string | null;
	name: string;
	repoUrl?: string | null;
	slug: string;
	tagline: string;
}

/** A row of GET /api/sponsorships/active. */
export interface ActiveSponsorship {
	adCopy?: string;
	companyName?: string;
	ctaText?: string;
	ctaUrl?: string;
	logoUrl?: string;
	slot?: string;
	websiteUrl?: string;
}

/** The sponsor the rail shows, checked and ready to draw. */
export interface RailSponsor {
	copy?: string;
	cta: string;
	href: string;
	logo?: string;
	name: string;
}

/** A row of GET /api/brands?kind=outlets. */
export interface NewsOutlet {
	logo?: string | null;
	name: string;
	newsCount: number;
	slug: string;
}

/** A row of GET /api/news/categories. */
export interface NewsTopic {
	count: number;
	name: string;
}

/** The slot sold as the home page placement ("Homepage hero"). */
const HOME_SLOT = "platinum";

const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? "";

/** Public lists change slowly; a few minutes old is fresh enough here. */
const REVALIDATE_S = 300;

/** A public list of the API, or the fallback when it cannot be read. */
export async function publicJson<T>(path: string, fallback: T): Promise<T> {
	try {
		const res = await fetch(`${SERVER_URL}${path}`, {
			next: { revalidate: REVALIDATE_S },
		});
		if (!res.ok) {
			return fallback;
		}
		return (await res.json()) as T;
	} catch {
		return fallback;
	}
}

/** An http(s) address as it is, or undefined for anything else. */
export function webUrl(value: string | null | undefined): string | undefined {
	if (!value) {
		return;
	}
	try {
		const url = new URL(value);
		return url.protocol === "https:" || url.protocol === "http:"
			? url.toString()
			: undefined;
	} catch {
		return;
	}
}

/**
 * The logo of an entry: its maker's, else its own, else the owner of its
 * repository.
 */
export function railEntryLogo(entry: RailEntry): string | undefined {
	return entryLogoSrc(
		{
			brandLogo: webUrl(entry.brand?.logo),
			entryLogo: entryOwnLogo(entry),
			githubOwner: entryGithub(entry)?.repo.owner,
		},
		96
	);
}

const PAGE_KINDS = new Set(["tool", "skill", "mcp", "component-library"]);

/** The page of an entry in the directory, or undefined for an odd kind. */
export function railEntryHref(entry: RailEntry): string | undefined {
	if (!(entry.kind && PAGE_KINDS.has(entry.kind))) {
		return;
	}
	return entryHref({ kind: entry.kind as CatalogEntryKind, slug: entry.slug });
}

/** The star count of an entry's repository, when it has one. */
export function railEntryStars(entry: RailEntry): number | undefined {
	return entryGithub(entry)?.stars;
}

/**
 * The paid home page placement that is live, with a name and a working
 * address, or null. Other slots buy a badge or the newsletter, not this.
 */
export function pickRailSponsor(
	rows: readonly ActiveSponsorship[]
): RailSponsor | null {
	for (const row of rows) {
		const name = row.companyName?.trim();
		const href = webUrl(row.ctaUrl) ?? webUrl(row.websiteUrl);
		if (row.slot !== HOME_SLOT || !name || !href) {
			continue;
		}
		return {
			copy: row.adCopy?.trim() || undefined,
			cta: row.ctaText?.trim() || `Visit ${name}`,
			href,
			logo: webUrl(row.logoUrl),
			name,
		};
	}
	return null;
}

/** The outlets with stories, most first, as many as asked. */
export function topOutlets(
	rows: readonly NewsOutlet[],
	count: number
): NewsOutlet[] {
	return rows
		.filter((row) => row.newsCount > 0 && row.slug && row.name)
		.slice(0, count);
}

/** How many kinds of story the rail names; the news page has them all. */
const TOPIC_COUNT = 5;

/**
 * The kinds of story the news page names, with stories, most first. "Other"
 * is the catch-all, not a kind worth a link here, so it stays on the news page.
 */
export function weekTopics(rows: readonly NewsTopic[]): NewsTopic[] {
	return rows
		.filter(
			(row) =>
				row.count > 0 && row.name !== "other" && NEWS_CATEGORY_LABELS[row.name]
		)
		.sort((a, b) => b.count - a.count)
		.slice(0, TOPIC_COUNT);
}

/** The entries with a star count, as many as asked. */
export function starredEntries(
	rows: readonly RailEntry[],
	count: number
): RailEntry[] {
	return rows
		.filter((row) => (railEntryStars(row) ?? 0) > 0 && railEntryHref(row))
		.slice(0, count);
}

const COMPACT = new Intl.NumberFormat("en", { notation: "compact" });

/** 549779 reads "550K", 1234 "1.2K". */
export function compactCount(value: number): string {
	return COMPACT.format(value);
}
