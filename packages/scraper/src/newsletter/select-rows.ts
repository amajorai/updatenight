/**
 * Stored rows turned into candidates of an issue. Pure: select.ts reads the
 * rows, these functions keep only clean text and safe addresses, and a row
 * without what the email needs (a name, a page, an outlet link) is dropped.
 */
import type {
	IssueSponsor,
	IssueTrendingPick,
} from "@updatenight/types/newsletter";
import {
	type NewsCandidate,
	scoreNews,
	scoreTool,
	type ToolCandidate,
} from "./select-score.ts";
import {
	cleanSentence,
	cleanText,
	cleanTrendingText,
	clip,
	firstSentence,
} from "./select-text.ts";
import {
	entryPageUrl,
	httpsImage,
	newsPageUrl,
	safeUrl,
	urlKey,
	withRef,
} from "./select-urls.ts";

/** Longest texts kept from a row, in characters. */
export const TEXT_LIMITS = {
	name: 80,
	tagline: 180,
	description: 600,
	title: 200,
	summary: 600,
	whyItMatters: 400,
	trending: 220,
	sponsorName: 60,
	sponsorText: 300,
} as const;

interface Id {
	toString(): string;
}

export interface EntryRow {
	_id: Id;
	categories?: string[] | null;
	description?: string | null;
	featured?: boolean | null;
	github?: { stars?: number | null } | null;
	homepageUrl?: string | null;
	kind: string;
	name: string;
	ogImage?: string | null;
	pricing?: string | null;
	publishedAt?: Date | null;
	repoUrl?: string | null;
	screenshots?: string[] | null;
	slug: string;
	source?: { kind?: string | null } | null;
	tagline?: string | null;
}

export interface NewsRow {
	_id: Id;
	category?: string | null;
	image?: string | null;
	postedAt: Date;
	relatedEntries?: unknown[] | null;
	sourceName: string;
	sourceUrl: string;
	summary?: string | null;
	title: string;
	whyItMatters?: string | null;
}

export interface TrendingRow {
	description?: string | null;
	name: string;
	signal?: number | null;
	url: string;
	videosFound?: number | null;
}

export interface SponsorshipRow {
	adCopy?: string | null;
	companyName?: string | null;
	ctaUrl?: string | null;
	websiteUrl?: string | null;
}

/** The picture of an entry: its share image, else its first screenshot. */
export function entryImage(row: EntryRow): string | null {
	return httpsImage(row.ogImage) ?? httpsImage(row.screenshots?.[0]);
}

export function toolCandidate(
	row: EntryRow,
	activity: { fresh: boolean; saves: number; views: number },
	siteUrl: string
): ToolCandidate | null {
	const name = cleanText(row.name).slice(0, TEXT_LIMITS.name).trim();
	const url = entryPageUrl(siteUrl, row);
	if (!(name && url)) {
		return null;
	}
	const image = entryImage(row);
	const stars = row.github?.stars ?? 0;
	const description = clip(row.description, TEXT_LIMITS.description);
	const tagline =
		clip(row.tagline, TEXT_LIMITS.tagline) || firstSentence(description);
	const pricing =
		row.pricing && row.pricing !== "unknown" ? row.pricing : undefined;
	const sourceKeys = [row.homepageUrl, row.repoUrl]
		.map(urlKey)
		.filter((key): key is string => key !== null);
	return {
		entryId: row._id.toString(),
		kind: row.kind,
		slug: row.slug,
		name,
		tagline: cleanSentence(tagline),
		url,
		...(image ? { image } : {}),
		...(pricing ? { pricing } : {}),
		...(stars > 0 ? { stars } : {}),
		categories: (row.categories ?? []).map(cleanText).filter(Boolean),
		description,
		fresh: activity.fresh,
		views: activity.views,
		saves: activity.saves,
		sourceKeys,
		score: scoreTool({
			views: activity.views,
			saves: activity.saves,
			stars,
			featured: row.featured === true,
			hasImage: image !== null,
			trending: row.source?.kind === "trending",
		}),
	};
}

export function newsCandidate(
	row: NewsRow,
	siteUrl: string
): NewsCandidate | null {
	const newsId = row._id.toString();
	const title = clip(row.title, TEXT_LIMITS.title);
	const sourceName = cleanText(row.sourceName);
	const outlet = safeUrl(row.sourceUrl);
	const url = newsPageUrl(siteUrl, newsId);
	if (!(title && sourceName && outlet && url)) {
		return null;
	}
	const image = httpsImage(row.image);
	const whyItMatters = clip(row.whyItMatters, TEXT_LIMITS.whyItMatters);
	const category = row.category ?? "other";
	return {
		newsId,
		title,
		sourceName,
		sourceUrl: withRef(outlet),
		url,
		...(image ? { image } : {}),
		postedAt: row.postedAt.toISOString(),
		summary: clip(row.summary, TEXT_LIMITS.summary),
		whyItMatters,
		category,
		score: scoreNews({
			category,
			hasImage: image !== null,
			hasWhy: whyItMatters !== "",
			related: row.relatedEntries?.length ?? 0,
		}),
	};
}

export function trendingPick(row: TrendingRow): IssueTrendingPick | null {
	const name = cleanText(row.name).slice(0, TEXT_LIMITS.name).trim();
	const url = safeUrl(row.url);
	if (!(name && url)) {
		return null;
	}
	const description = cleanTrendingText(row.description);
	return {
		name,
		description:
			description.toLowerCase() === `${name.toLowerCase()}.`
				? ""
				: clip(description, TEXT_LIMITS.trending),
		url,
		signal: Math.max(0, Math.round(row.signal ?? 0)),
		videos: Math.max(0, Math.round(row.videosFound ?? 0)),
	};
}

/** The sponsor block of an issue, or null when the row lacks a part. */
export function issueSponsor(row: SponsorshipRow): IssueSponsor | null {
	const name = cleanText(row.companyName).slice(0, TEXT_LIMITS.sponsorName);
	const text = clip(cleanSentence(row.adCopy), TEXT_LIMITS.sponsorText);
	const url = safeUrl(row.ctaUrl) ?? safeUrl(row.websiteUrl);
	if (!(name && text && url)) {
		return null;
	}
	return { name: name.trim(), text, url };
}
