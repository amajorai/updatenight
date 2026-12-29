import {
	ARCHIVE_KINDS,
	type ArchiveKind,
	type IssueSummary,
	type IssueTrendingPick,
	type NewsletterKind,
} from "@updatenight/types/newsletter";
import {
	ENTRY_KIND_LABELS,
	PRICING_LABELS,
} from "@updatenight/ui/components/entry-badge";

/**
 * Pure helpers of the newsletter pages: names, dates and addresses. Kept
 * apart from the components so the tests need no React.
 */

export const KIND_LABELS: Record<NewsletterKind, string> = {
	weekly: "Weekly digest",
	daily: "Daily digest",
	"for-you": "For You",
};

/** The pill names of the archive filter. */
export const KIND_FILTER_LABELS: Record<NewsletterKind, string> = {
	weekly: "Weekly",
	daily: "Daily",
	"for-you": "For You",
};

export const NEWSLETTER_PATH = "/newsletter";

const PERIOD_KEY = /^\d{4}-\d{2}-\d{2}$/;

// The period key is a calendar day already in the send time zone, so it is
// read and shown as UTC: the same day on the server and in every browser.
const DAY_FORMAT = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
	timeZone: "UTC",
});

/** "5 Dec 2026": the day an issue is for, or the day it was sent. */
export function issueDateLabel(
	issue: Pick<IssueSummary, "periodKey" | "sentAt">
): string {
	if (PERIOD_KEY.test(issue.periodKey)) {
		const day = new Date(`${issue.periodKey}T00:00:00.000Z`);
		if (!Number.isNaN(day.getTime())) {
			return DAY_FORMAT.format(day);
		}
	}
	const sent = issue.sentAt ? new Date(issue.sentAt) : null;
	return sent && !Number.isNaN(sent.getTime())
		? DAY_FORMAT.format(sent)
		: issue.periodKey;
}

const STORY_DAY_FORMAT = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
});

/** "26 Nov": the day a story was posted, the same in every time zone; "" when unknown. */
export function storyDateLabel(postedAt: string): string {
	const day = new Date(postedAt);
	return Number.isNaN(day.getTime()) ? "" : STORY_DAY_FORMAT.format(day);
}

/** The address of an issue in the archive. */
export function issueHref(slug: string): string {
	return `${NEWSLETTER_PATH}/${encodeURIComponent(slug)}`;
}

/** The archive, all issues or one kind. */
export function archiveHref(kind?: ArchiveKind): string {
	return kind ? `${NEWSLETTER_PATH}?kind=${kind}` : NEWSLETTER_PATH;
}

/** The kind filter of the archive from the address; anything else is "all". */
export function archiveKind(
	value: string | string[] | undefined
): ArchiveKind | undefined {
	const text = Array.isArray(value) ? value[0] : value;
	return ARCHIVE_KINDS.find((kind) => kind === text);
}

/** True when a reader without a paid plan cannot read the issue. */
export function issueLockedFor(
	kind: NewsletterKind,
	dailyAvailable: boolean
): boolean {
	return kind === "daily" && !dailyAvailable;
}

/**
 * The path of a link that points at a page of the site. An issue stores its
 * links absolute (they go out in emails), so the origin is dropped and the
 * link stays on the site the reader is on. Null for anything that is not an
 * http address.
 */
export function sitePath(url: string): string | null {
	try {
		const parsed = new URL(url);
		if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
			return null;
		}
		return `${parsed.pathname}${parsed.search}${parsed.hash}`;
	} catch {
		return null;
	}
}

/**
 * The site path of a link that may point anywhere: a path when it is on the
 * site at `siteUrl`, null when it leaves the site.
 */
export function pathOnSite(url: string, siteUrl: string): string | null {
	try {
		return new URL(url).host === new URL(siteUrl).host ? sitePath(url) : null;
	} catch {
		return null;
	}
}

const WWW = /^www\./;

function hostOf(url: string): string | null {
	try {
		return new URL(url).hostname.replace(WWW, "");
	} catch {
		return null;
	}
}

const COUNT = new Intl.NumberFormat("en-US");

/**
 * What the number of a trending pick means, by where it was seen: stars on
 * GitHub this week, or points on Show HN. Null when the place is not known,
 * because a bare number says nothing.
 */
export function trendingSignalLabel(pick: IssueTrendingPick): string | null {
	if (pick.signal <= 0) {
		return null;
	}
	const host = hostOf(pick.url);
	const count = COUNT.format(pick.signal);
	if (host === "github.com") {
		return `${count} ${pick.signal === 1 ? "star" : "stars"} this week`;
	}
	if (host === "news.ycombinator.com") {
		return `${count} ${pick.signal === 1 ? "point" : "points"} on Show HN`;
	}
	return null;
}

/** "In 4 YouTube videos", or null when no video covers it. */
export function videoCountLabel(videos: number): string | null {
	if (videos <= 0) {
		return null;
	}
	return `In ${COUNT.format(videos)} YouTube ${videos === 1 ? "video" : "videos"}`;
}

function knownLabel(
	labels: Record<string, string>,
	key: string | undefined
): string | null {
	if (!(key && Object.hasOwn(labels, key))) {
		return null;
	}
	return labels[key] ?? null;
}

/** "Open source", "Free": the pricing of a tool pick as the cards say it. */
export function pricingLabel(pricing: string | undefined): string | null {
	// "unknown" says nothing a reader can use, so it is left out.
	return pricing === "unknown" ? null : knownLabel(PRICING_LABELS, pricing);
}

/** The kind of a tool pick as the cards name it. */
export function toolKindLabel(kind: string): string {
	return knownLabel(ENTRY_KIND_LABELS, kind) ?? "Tool";
}

/**
 * The archive list after "Load more". The cursor is a send time, so an issue
 * sent in the same second as the last one shown can come again; it is
 * listed once.
 */
export function appendIssues(
	shown: readonly IssueSummary[],
	more: readonly IssueSummary[]
): IssueSummary[] {
	const ids = new Set(shown.map((issue) => issue.id));
	return [...shown, ...more.filter((issue) => !ids.has(issue.id))];
}
