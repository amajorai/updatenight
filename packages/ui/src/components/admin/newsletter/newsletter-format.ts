/**
 * Words and numbers of the admin newsletter page: rates, changes over a
 * number of days, labels and dates in the newsletter's time zone. Pure, so
 * the math is tested without rendering.
 */
import type {
	IssueContent,
	IssueLink,
	IssueStats,
	IssueStatus,
	IssueSummary,
	NewsletterKind,
	SubscriberGrowthPoint,
	SubscriberImportResult,
	SubscriberSource,
	SubscriberStatus,
} from "@updatenight/types/newsletter";
import type { IssueTextPatch } from "./newsletter-api";

const counts = new Intl.NumberFormat("en-US");
const SENTENCE_END_RE = /[.!?]$/;

export function formatCount(value: number): string {
	return counts.format(value);
}

/** "1 reader", "3 readers". */
export function plural(value: number, noun: string, many = `${noun}s`) {
	return `${formatCount(value)} ${value === 1 ? noun : many}`;
}

/** A rate from 0 to 1 as a percent with one decimal, or a dash for none. */
export function formatRate(rate: number | null): string {
	if (rate === null) {
		return "–";
	}
	const percent = Math.round(rate * 1000) / 10;
	return `${percent}%`;
}

/** A change with its sign, "+12", "-3", "0". */
export function formatChange(change: number): string {
	return change > 0 ? `+${formatCount(change)}` : formatCount(change);
}

/**
 * What a rate of an issue is counted against: the emails the provider
 * delivered, or the ones handed to it while delivery reports have not come
 * in (or the provider sends none).
 */
export function rateBase(stats: IssueStats): number {
	return stats.delivered > 0 ? stats.delivered : stats.sent;
}

function share(part: number, whole: number): number | null {
	return whole > 0 ? Math.min(1, part / whole) : null;
}

export function openRate(stats: IssueStats): number | null {
	return share(stats.opened, rateBase(stats));
}

export function clickRate(stats: IssueStats): number | null {
	return share(stats.clicked, rateBase(stats));
}

/**
 * Open and click rate of the last `count` sent issues together: every
 * reader of those issues counts once per issue, so a small issue does not
 * weigh as much as a large one.
 */
export function recentRates(
	issues: readonly (IssueSummary & { stats: IssueStats })[],
	count: number
): { click: number | null; issues: number; open: number | null } {
	const sent = issues
		.filter((issue) => issue.status === "sent" && issue.sentAt)
		.toSorted((a, b) => (b.sentAt ?? "").localeCompare(a.sentAt ?? ""))
		.slice(0, count);
	let base = 0;
	let opened = 0;
	let clicked = 0;
	for (const issue of sent) {
		base += rateBase(issue.stats);
		opened += issue.stats.opened;
		clicked += issue.stats.clicked;
	}
	return {
		issues: sent.length,
		open: share(opened, base),
		click: share(clicked, base),
	};
}

/**
 * Readers now minus readers at the end of the day `days` days ago, or null
 * when the chart does not reach that far back.
 */
export function growthChange(
	growth: readonly SubscriberGrowthPoint[],
	days: number
): number | null {
	const last = growth.at(-1);
	const then = growth.at(-1 - days);
	if (!(last && then)) {
		return null;
	}
	return last.active - then.active;
}

/** Readers that left in the last `days` days, today included. */
export function leftWithin(
	growth: readonly SubscriberGrowthPoint[],
	days: number
): number {
	let left = 0;
	for (const point of growth.slice(-days)) {
		left += point.left;
	}
	return left;
}

/** The links readers clicked most, most clicks first. */
export function topLinks(links: readonly IssueLink[], count: number) {
	return links
		.filter((link) => link.clicks > 0)
		.toSorted((a, b) => b.clicks - a.clicks || b.uniqueClicks - a.uniqueClicks)
		.slice(0, count);
}

export const ISSUE_STATUS_LABEL: Record<IssueStatus, string> = {
	draft: "Draft",
	sending: "Sending",
	sent: "Sent",
	halted: "Stopped",
	skipped: "Skipped",
};

export const SUBSCRIBER_STATUS_LABEL: Record<SubscriberStatus, string> = {
	pending: "Not confirmed",
	active: "Active",
	unsubscribed: "Unsubscribed",
	bounced: "Bounced",
	complained: "Marked as spam",
};

export const SOURCE_LABEL: Record<SubscriberSource, string> = {
	site: "Site forms",
	account: "Account settings",
	waitlist: "Old digest list",
	substack: "Substack",
	admin: "Added by an admin",
};

export const KIND_LABEL: Record<NewsletterKind, string> = {
	weekly: "Weekly",
	daily: "Daily",
};

const WEEKDAYS = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
] as const;

export function weekdayName(day: number): string {
	return WEEKDAYS[day] ?? "Unknown day";
}

/** An hour of the day on a 24 hour clock, "10:00". */
export function hourLabel(hour: number): string {
	return `${String(hour).padStart(2, "0")}:00`;
}

/** The place name of a time zone, "Asia/Singapore" is "Singapore". */
export function zoneName(zone: string): string {
	return (zone.split("/").at(-1) ?? zone).replaceAll("_", " ");
}

const dateTimeFormats = new Map<string, Intl.DateTimeFormat>();

/** "Sat 12 Dec, 10:00" in a time zone. */
export function formatDateTime(iso: string, zone: string): string {
	let format = dateTimeFormats.get(zone);
	if (!format) {
		format = new Intl.DateTimeFormat("en-GB", {
			timeZone: zone,
			weekday: "short",
			day: "numeric",
			month: "short",
			hour: "2-digit",
			minute: "2-digit",
			hourCycle: "h23",
		});
		dateTimeFormats.set(zone, format);
	}
	const parts = format.formatToParts(new Date(iso));
	const part = (type: string) =>
		parts.find((item) => item.type === type)?.value ?? "";
	return `${part("weekday")} ${part("day")} ${part("month")}, ${part("hour")}:${part("minute")}`;
}

const dayKeyFormats = new Map<string, Intl.DateTimeFormat>();

/** The local day of an instant in a time zone, "2026-12-05". */
export function localDayKey(iso: string, zone: string): string {
	let format = dayKeyFormats.get(zone);
	if (!format) {
		// en-CA writes dates as year-month-day.
		format = new Intl.DateTimeFormat("en-CA", {
			timeZone: zone,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
		});
		dayKeyFormats.set(zone, format);
	}
	return format.format(new Date(iso));
}

const dayFormat = new Intl.DateTimeFormat("en-GB", {
	timeZone: "UTC",
	day: "numeric",
	month: "short",
	year: "numeric",
});
const shortDayFormat = new Intl.DateTimeFormat("en-GB", {
	timeZone: "UTC",
	day: "numeric",
	month: "short",
});

/** A local day key, "2026-12-05", as "5 Dec 2026" (or "5 Dec"). */
export function formatDay(dayKey: string, withYear = true): string {
	const date = new Date(`${dayKey}T00:00:00.000Z`);
	if (Number.isNaN(date.getTime())) {
		return dayKey;
	}
	return (withYear ? dayFormat : shortDayFormat).format(date);
}

/** Pages of a list, at least one. */
/** The day a reader joined, in the newsletter time zone once it is known. */
export function readerDay(iso: string | undefined, zone: string | undefined) {
	if (!iso) {
		return "–";
	}
	return formatDay(zone ? localDayKey(iso, zone) : iso.slice(0, 10));
}

export function pageCount(total: number, pageSize: number): number {
	return Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
}

/** The four counts of an import, with the words the admin page shows. */
export function importCounts(
	result: SubscriberImportResult
): { label: string; value: number }[] {
	return [
		{ label: "New", value: result.added },
		{ label: "Already on the list", value: result.existing },
		{ label: "Unsubscribed or bounced", value: result.unsubscribed },
		{ label: "Invalid", value: result.invalid },
	];
}

/**
 * What became, or would become, of the new addresses of an import. With
 * confirmation emails nobody is a reader yet: each joins by their link.
 */
function addedWords(result: SubscriberImportResult): string {
	if (result.mail === "confirm") {
		const addresses = plural(result.added, "new address", "new addresses");
		return result.dryRun
			? `${addresses} to ask to confirm`
			: `${addresses} asked to confirm, no reader before the link is clicked`;
	}
	const readers = plural(result.added, "new reader");
	return result.dryRun ? `${readers} to add` : `${readers} added`;
}

/** One plain sentence on what an import did, or what a dry run found. */
export function importSummary(result: SubscriberImportResult): string {
	const parts = [addedWords(result)];
	if (result.existing > 0) {
		parts.push(`${formatCount(result.existing)} already on the list`);
	}
	if (result.unsubscribed > 0) {
		parts.push(
			`${formatCount(result.unsubscribed)} unsubscribed or bounced, never mailed`
		);
	}
	if (result.invalid > 0) {
		parts.push(`${plural(result.invalid, "row")} without a usable address`);
	}
	if (result.confirmationsQueued > 0) {
		parts.push(
			`${plural(result.confirmationsQueued, "confirmation email")} ${result.dryRun ? "to queue" : "queued"}`
		);
	}
	const read = `${plural(result.total, "row")} read.`;
	const sentence = `${parts.join(", ")}. ${read}`;
	return result.dryRun ? `Dry run, nothing written: ${sentence}` : sentence;
}

export type IssueWords = Pick<IssueContent, "intro" | "preheader" | "subject">;

/** Only the fields that changed, trimmed; empty when nothing did. */
export function changedWords(
	before: IssueWords,
	after: IssueWords
): IssueTextPatch {
	const patch: IssueTextPatch = {};
	for (const field of ["subject", "preheader", "intro"] as const) {
		const value = after[field].trim();
		if (value !== before[field].trim()) {
			patch[field] = value;
		}
	}
	return patch;
}

type DraftStatus = "empty" | "exists" | "made";

/** What "Make a draft" did, as a notice under the buttons. */
export const DRAFT_NOTES: Record<DraftStatus, string> = {
	made: "The draft is ready to read.",
	exists: "The next send already has an issue, so nothing new was made.",
	empty:
		"Too few new tools and stories for an issue: it was stored as skipped.",
};

/** What "Rebuild" did to a draft, as a toast. */
export const REBUILD_NOTES: Record<DraftStatus, string> = {
	made: "Draft rebuilt",
	exists:
		"The next send already has an issue that is not this draft, so nothing was rebuilt.",
	empty:
		"Too few new tools and stories, so the issue was stored as skipped and will not go out.",
};

/** The toast of a send that did not start, with the server's reason. */
export function sendRefusal(reason: string | undefined): string {
	const lead = "The send did not start.";
	const text = reason?.trim() ?? "";
	if (!text || text.startsWith(lead.slice(0, -1))) {
		return text ? asSentence(text) : lead;
	}
	return `${lead} ${asSentence(text)}`;
}

/**
 * What a test email is while the public pages are off: made exactly like a
 * reader's, so its view in browser and settings links open those pages.
 */
export const TEST_MAIL_PUBLIC_OFF =
	'The public newsletter pages are off (NEWSLETTER_PUBLIC_ENABLED), so the view in browser and settings links of a test email answer "Page not found" until they are on. Its unsubscribe link works.';

/** A reason as a sentence: a capital first letter and a full stop. */
export function asSentence(reason: string): string {
	const text = reason.trim();
	const capital = `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
	return SENTENCE_END_RE.test(capital) ? capital : `${capital}.`;
}
