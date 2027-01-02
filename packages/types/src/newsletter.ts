/**
 * The Update Night newsletter: who gets it, the issues that were made, and
 * one row per email with what the reader did with it. The weekly digest is
 * free; the daily digest is for paid plans. The For You edition is free for
 * members who turn it on: it needs an account, because it is made from what
 * the member saved, picked and read.
 */

export const NEWSLETTER_KINDS = ["weekly", "daily", "for-you"] as const;
export type NewsletterKind = (typeof NEWSLETTER_KINDS)[number];

/** The kinds with public pages. A For You issue differs per reader. */
export const ARCHIVE_KINDS = ["weekly", "daily"] as const;
export type ArchiveKind = (typeof ARCHIVE_KINDS)[number];

/** The next send of each kind; For You only while the edition is on. */
export type NextSendTimes = Record<ArchiveKind, string> & {
	"for-you"?: string;
};

/**
 * "pending": typed an address and has not confirmed it yet, gets nothing.
 * "active": confirmed, gets what the cadences say.
 * "unsubscribed", "bounced", "complained": gets nothing, ever, unless the
 * reader subscribes again (which only an unsubscribed address may do).
 */
export const SUBSCRIBER_STATUSES = [
	"pending",
	"active",
	"unsubscribed",
	"bounced",
	"complained",
] as const;
export type SubscriberStatus = (typeof SUBSCRIBER_STATUSES)[number];

/**
 * Where the opt-in came from: a form of the site, the email settings of an
 * account, the old waitlist form ("Get the digest"), the Substack list, or
 * an admin.
 */
export const SUBSCRIBER_SOURCES = [
	"site",
	"account",
	"waitlist",
	"substack",
	"admin",
] as const;
export type SubscriberSource = (typeof SUBSCRIBER_SOURCES)[number];

/**
 * "draft": made, not sent, may still be edited. "sending": going out, a
 * stopped run goes on from where it was. "sent": every reader was handled.
 * "halted": stopped by the bounce or complaint limit, or by an admin.
 * "skipped": its time passed with nothing worth sending.
 */
export const ISSUE_STATUSES = [
	"draft",
	"sending",
	"sent",
	"halted",
	"skipped",
] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

/**
 * "queued": not handed to the provider yet. "failed": the provider refused
 * it. "left-out": its first try had no answer and a day nearly passed, so it
 * is not tried again (UNANSWERED_LEFT_OUT_REASON).
 */
export const DELIVERY_STATUSES = [
	"queued",
	"sent",
	"delivered",
	"bounced",
	"complained",
	"failed",
	"left-out",
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

/**
 * Why an email is left out after its first try got no answer. The provider
 * keeps the key that stops a second email for 24 hours only, so after 23
 * hours another try could put the email in the inbox twice. The admin's
 * issue report shows these words with the count (IssueStats.leftOut).
 */
export const UNANSWERED_LEFT_OUT_REASON =
	"The email provider gave no clear answer to the first try, and after 23 hours another try could send the email twice, so it was not tried again";

/** Who wrote the words of an issue: the model, or the fixed fallback. */
export const ISSUE_WRITERS = ["ai", "rules"] as const;
export type IssueWriter = (typeof ISSUE_WRITERS)[number];

export const ISSUE_LINK_SECTIONS = [
	"tool",
	"news",
	"trending",
	"sponsor",
	"site",
] as const;
export type IssueLinkSection = (typeof ISSUE_LINK_SECTIONS)[number];

/** A tool, skill, MCP server or component library picked for an issue. */
export interface IssueToolPick {
	/** One or two plain sentences on why it is in the issue. */
	blurb: string;
	entryId: string;
	/** An absolute https picture, or none. */
	image?: string;
	kind: string;
	name: string;
	/** "free", "open-source" and so on, when known. */
	pricing?: string;
	slug: string;
	stars?: number;
	tagline: string;
	/** The entry's page on the site (absolute). */
	url: string;
}

export interface IssueNewsPick {
	/** One or two plain sentences on what happened and why it matters. */
	blurb: string;
	image?: string;
	newsId: string;
	/** ISO time the story was posted. */
	postedAt: string;
	sourceName: string;
	/** The story at its outlet (absolute). */
	sourceUrl: string;
	title: string;
	/** The story's page on the site (absolute). */
	url: string;
}

/** A tool seen trending this period that enough YouTube videos cover. */
export interface IssueTrendingPick {
	description: string;
	name: string;
	/** Stars this week, or Show HN points. */
	signal: number;
	url: string;
	videos: number;
}

export interface IssueSponsor {
	name: string;
	text: string;
	url: string;
}

/** Everything a reader sees in an issue, stored with it when it is made. */
export interface IssueContent {
	/** Two or three sentences that open the issue. */
	intro: string;
	news: IssueNewsPick[];
	/** The line a mail program shows after the subject. */
	preheader: string;
	sponsor?: IssueSponsor;
	subject: string;
	tools: IssueToolPick[];
	trending: IssueTrendingPick[];
}

/**
 * One link of an issue. A click goes through the tracking address by the
 * index of the link, and the address a reader lands on is read from here,
 * never from the request.
 */
export interface IssueLink {
	clicks: number;
	label: string;
	section: IssueLinkSection;
	uniqueClicks: number;
	url: string;
}

export interface IssueStats {
	bounced: number;
	/** Readers that clicked at least one link. */
	clicked: number;
	clicks: number;
	complained: number;
	delivered: number;
	failed: number;
	/** Emails not tried again a day after a first try with no answer. */
	leftOut: number;
	/** Readers that opened at least once. */
	opened: number;
	opens: number;
	/** Readers the issue was made for when the send started. */
	recipients: number;
	sent: number;
	unsubscribed: number;
}

export const EMPTY_ISSUE_STATS: IssueStats = {
	recipients: 0,
	sent: 0,
	delivered: 0,
	failed: 0,
	leftOut: 0,
	opened: 0,
	opens: 0,
	clicked: 0,
	clicks: 0,
	unsubscribed: 0,
	bounced: 0,
	complained: 0,
};

/**
 * The picture of an issue, drawn once from what is in it and then kept: the
 * feed, the archive, the page, its share picture and the email show the same
 * one. An issue without one is shown with its words only.
 */
export interface IssueBanner {
	/** Says what the picture shows, for readers who do not see it. */
	alt: string;
	height: number;
	/** An absolute https address. */
	url: string;
	width: number;
}

/** An issue as the archive lists it. */
export interface IssueSummary {
	banner?: IssueBanner;
	id: string;
	kind: NewsletterKind;
	/** The local day the issue is for, "2026-12-05". */
	periodKey: string;
	preheader: string;
	sentAt: string | null;
	/** "weekly-2026-12-05": the address of the issue in the archive. */
	slug: string;
	status: IssueStatus;
	subject: string;
}

/** An issue as the archive shows it. A locked issue has no picks. */
export interface PublicIssue extends IssueSummary {
	content: IssueContent | null;
	/** True for a daily issue a reader without a paid plan asks for. */
	locked: boolean;
}

/** What a reader may change about their own subscription. */
export interface SubscriberPreferences {
	daily: boolean;
	/** Whether the reader's plan includes the daily digest right now. */
	dailyAvailable: boolean;
	/** The address with its name part masked, "j***@example.com". */
	email: string;
	/**
	 * Whether the reader gets the For You edition. Left out while it is not
	 * offered to them: the edition is off, or they have no account.
	 */
	forYou?: boolean;
	status: SubscriberStatus;
	weekly: boolean;
}

/** What the newsletter settings of a signed-in member read (GET /me). */
export interface MemberNewsletter {
	/** Whether the plan of the account includes the daily digest right now. */
	dailyAvailable: boolean;
	/** Null when the address of the account is not on the list. */
	preferences: SubscriberPreferences | null;
}

/** What a change of those settings answers (PUT /me). */
export interface MemberNewsletterSaved {
	/**
	 * With `preferences` it is true when a confirmation email went out just
	 * now. Without, it is true when the owner of the address was asked as the
	 * signup form asks, which sends an email only to an address that may still
	 * get one.
	 */
	confirmationSent: boolean;
	/**
	 * Null when the account may not see or change a row. Its address is not
	 * verified, or the address is on the row of another account.
	 */
	preferences: SubscriberPreferences | null;
}

/** An issue with its numbers, for the admin pages. */
export interface AdminIssue extends IssueSummary {
	content: IssueContent;
	haltReason: string | null;
	links: IssueLink[];
	stats: IssueStats;
	writer: IssueWriter;
}

export interface SubscriberCounts {
	active: number;
	bounced: number;
	complained: number;
	/** Active readers with the daily digest on and a paid plan. */
	daily: number;
	/** Active members with For You on; left out while the edition is off. */
	forYou?: number;
	pending: number;
	unsubscribed: number;
	/** Active readers with the weekly digest on. */
	weekly: number;
}

/** One day of the subscriber chart. */
export interface SubscriberGrowthPoint {
	/** Active readers at the end of the day. */
	active: number;
	/** "2026-12-05". */
	day: string;
	joined: number;
	left: number;
}

/** How the automation is set and whether it may send. */
export interface NewsletterAutomation {
	dailyHour: number;
	enabled: boolean;
	from: string;
	/**
	 * Whether the public newsletter pages are on (NEWSLETTER_PUBLIC_ENABLED).
	 * Off, a test email still goes out, but its view in browser and settings
	 * links open a missing page.
	 */
	publicEnabled: boolean;
	/** Why nothing is delivered right now; empty when the send path is open. */
	sendBlockedBy: string[];
	timezone: string;
	/** 0 is Sunday. */
	weeklyDay: number;
	weeklyHour: number;
}

export interface AdminNewsletterOverview {
	automation: NewsletterAutomation;
	counts: SubscriberCounts;
	growth: SubscriberGrowthPoint[];
	issues: (IssueSummary & { stats: IssueStats })[];
	/** Next send per kind as ISO times. */
	next: NextSendTimes;
	/** Signups by source, for readers that are active. */
	sources: Record<SubscriberSource, number>;
}

export interface AdminSubscriber {
	confirmedAt: string | null;
	createdAt: string;
	daily: boolean;
	email: string;
	id: string;
	/** Emails this reader got, opened and clicked. */
	received: number;
	source: SubscriberSource;
	status: SubscriberStatus;
	weekly: boolean;
}

/**
 * The mail an import sends. "none": the new readers join as confirmed
 * readers of the old list, and nobody gets an email. "confirm": each new
 * reader gets a confirmation email and joins only after the click (the
 * newsletter's tick sends them at the send rate). Chosen per run.
 */
export const IMPORT_MAIL_CHOICES = ["none", "confirm"] as const;
export type ImportMailChoice = (typeof IMPORT_MAIL_CHOICES)[number];

/** What the admin page sends for one import run of a file. */
export interface SubscriberImportRequest {
	csv: string;
	/** True: count and write nothing. False: write. */
	dryRun: boolean;
	mail: ImportMailChoice;
	source: "admin" | "substack";
}

/** The counts of one import run, or of what it would do (a dry run). */
export interface SubscriberImportResult {
	/** New readers, added or (on a dry run) to be added. */
	added: number;
	/** Confirmation emails queued for the new readers; 0 unless "confirm". */
	confirmationsQueued: number;
	/** True when nothing was written: the counts are what a run would do. */
	dryRun: boolean;
	/** Rows already on the list, or repeated in the file; left as they are. */
	existing: number;
	/** Rows without a usable address. */
	invalid: number;
	/** The mail choice of the run. */
	mail: ImportMailChoice;
	/** Rows of the file. */
	total: number;
	/**
	 * Rows of readers who had left the old list (unsubscribed or bounced):
	 * stored as unsubscribed, or kept so, and never mailed.
	 */
	unsubscribed: number;
}
