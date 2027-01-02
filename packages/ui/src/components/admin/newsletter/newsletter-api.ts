/**
 * What the admin newsletter views take from the app they run in: its reads
 * and writes of the admin API. Reads throw on failure (the views show their
 * error state); writes answer `{ ok: false, error }` with the API's plain
 * message, so the admin reads why.
 */
import type {
	AdminIssue,
	AdminNewsletterOverview,
	AdminSubscriber,
	NewsletterKind,
	SubscriberImportRequest,
	SubscriberImportResult,
	SubscriberStatus,
} from "@updatenight/types/newsletter";

/** An issue with the html of its email, as the issue page shows it. */
export interface AdminIssueDetail extends AdminIssue {
	html: string;
}

export interface SubscriberPage {
	page: number;
	pageSize: number;
	subscribers: AdminSubscriber[];
	total: number;
}

export interface SubscriberQuery {
	page: number;
	/** Readers a page; the API takes 1 to 100. */
	pageSize?: number;
	q?: string;
	status?: SubscriberStatus;
}

export interface IssueTextPatch {
	intro?: string;
	preheader?: string;
	subject?: string;
}

export interface NewsletterWriteResult {
	error?: string;
	ok: boolean;
}

export interface DraftResult extends NewsletterWriteResult {
	issueId?: string;
	/** "made", "exists" (the next send already has an issue) or "empty". */
	status?: "empty" | "exists" | "made";
}

export interface ImportWriteResult extends NewsletterWriteResult {
	result?: SubscriberImportResult;
}

export interface NewsletterApi {
	/** Saves the CSV of every reader as a file. */
	downloadCsv: () => Promise<NewsletterWriteResult>;
	editIssue: (
		id: string,
		patch: IssueTextPatch
	) => Promise<NewsletterWriteResult>;
	halt: (id: string) => Promise<NewsletterWriteResult>;
	importCsv: (request: SubscriberImportRequest) => Promise<ImportWriteResult>;
	importWaitlist: (dryRun: boolean) => Promise<ImportWriteResult>;
	/** Null when the issue does not exist. */
	issue: (id: string) => Promise<AdminIssueDetail | null>;
	/** The page of one issue. */
	issueHref: (id: string) => string;
	/** Draws the banner of a draft, another one when it has one. */
	makeBanner: (id: string) => Promise<NewsletterWriteResult>;
	makeDraft: (kind: NewsletterKind, replace: boolean) => Promise<DraftResult>;
	overview: () => Promise<AdminNewsletterOverview>;
	/** The newsletter page itself, for the way back from an issue. */
	overviewHref: string;
	removeSubscriber: (id: string) => Promise<NewsletterWriteResult>;
	sendTest: (id: string) => Promise<NewsletterWriteResult>;
	subscribers: (query: SubscriberQuery) => Promise<SubscriberPage>;
}

/** React Query keys of the newsletter views, so a write can refresh them. */
export const NEWSLETTER_KEYS = {
	all: ["admin", "newsletter"] as const,
	overview: ["admin", "newsletter", "overview"] as const,
	issue: (id: string) => ["admin", "newsletter", "issue", id] as const,
	subscribers: (query: SubscriberQuery) =>
		["admin", "newsletter", "subscribers", query] as const,
};
