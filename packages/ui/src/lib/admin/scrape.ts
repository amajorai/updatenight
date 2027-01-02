import { errorMessage } from "@updatenight/ui/lib/admin/action-result";
import type { AutoScrapeApi } from "@updatenight/ui/lib/admin/auto-scrape";
import type { BadgeState } from "@updatenight/ui/lib/badge-classes";

/** What a "Scrape all" call returns. */
export interface TriggerResult {
	jobId: string;
	newUrls?: number;
	total?: number;
}

/** What became of a "Scrape all": the job it started, or why there is none. */
export type TriggerOutcome =
	| { kind: string; ok: true; started: TriggerResult }
	| { error: string; kind: string; ok: false };

/** Starts a "Scrape all" and reports a failed start instead of throwing. */
export async function startTrigger(
	kind: string,
	trigger: () => Promise<TriggerResult>
): Promise<TriggerOutcome> {
	try {
		return { kind, ok: true, started: await trigger() };
	} catch (error) {
		return {
			error: errorMessage(error, "Try again in a moment."),
			kind,
			ok: false,
		};
	}
}

/** What the page says after the name of the source: "job started · 3 URLs…". */
export function triggerNotice(outcome: TriggerOutcome): string {
	if (!outcome.ok) {
		return `job did not start. ${outcome.error}`;
	}
	const { newUrls, total } = outcome.started;
	const counts = [
		total === undefined ? null : ` · ${total} URLs`,
		newUrls === undefined ? null : ` · ${newUrls} new`,
	].filter(Boolean);
	return `job started${counts.join("")}. Processing in the background. Refresh to check.`;
}

/** The result of an import that ran before the call answered. */
export interface BatchImportResult {
	errors: string[];
	imported: number;
	skipped: number;
}

/** What an import call returns: a background job to poll, or a finished import. */
export type ImportStart = { jobId: string } | BatchImportResult;

/**
 * What a text paste started. The counts say what became of the pasted links;
 * an app that does not count leaves them out.
 */
export interface TextPasteStart {
	/** Links imported before. */
	doneCount?: number;
	jobId: string;
	newCount?: number;
	/** Links an earlier import left unfinished, tried again by this one. */
	retryCount?: number;
	/** Links another import works on, or has waiting. */
	waitingCount?: number;
}

export type JobState = "queued" | "running" | "done" | "failed";

export interface JobStatus {
	errors?: string[];
	extractedCount?: number;
	/** Links an import passed over (finished imports only). */
	skipped?: number;
	status: JobState;
}

export interface ComponentLibraryImportInput {
	componentsUrl: string;
	homepageUrl?: string;
	name: string;
	repoUrl?: string;
}

/** Bulk pipeline counts, see packages/scraper/src/bulk/job.ts. */
export interface PipelineCounts {
	catalog: number;
	extracted: number;
	failed: number;
	ingested: number;
	news: number;
	newsWritten: number;
	skipped: number;
	triaged: number;
	waitingExtract: number;
	waitingNews: number;
	waitingTriage: number;
}

export interface ScrapeJobSummary {
	createdAt?: string;
	errors: string[];
	extractedCount: number;
	id: string;
	inputSize: number;
	sourceKind: string;
	status: string;
}

export interface ScrapeStatus {
	entries: Record<string, number>;
	news: Record<string, number>;
	/** Present when the app runs the bulk pipeline. */
	pipeline?: PipelineCounts | null;
	rawSources: Record<string, { processed: number; unprocessed: number }>;
	recentJobs: ScrapeJobSummary[];
}

export const EMPTY_SCRAPE_STATUS: ScrapeStatus = {
	pipeline: null,
	rawSources: {},
	entries: {},
	news: {},
	recentJobs: [],
};

export interface BackfillStats {
	missingOg: number;
	missingShot: number;
	total: number;
}

export interface BackfillResult {
	errors: number;
	processed: number;
	updated: number;
}

export type ScrapeSourceKind = "github" | "discord" | "telegram";

export interface ScrapeSourceApi {
	/** Overrides the default card text when the app's import works differently. */
	description?: string;
	import: (count: number) => Promise<ImportStart>;
	trigger: () => Promise<TriggerResult>;
}

/** The app's calls behind the scrape page. Without `importComponentLibrary` that section is left out. */
export interface ScrapeApi {
	/** The automatic scrape section; left out when the app has none. */
	autoScrape?: AutoScrapeApi;
	backfillImages: (limit: number) => Promise<BackfillResult>;
	backfillStats: () => Promise<BackfillStats>;
	fetchStatus: () => Promise<ScrapeStatus>;
	importComponentLibrary?: (
		input: ComponentLibraryImportInput
	) => Promise<{ jobId: string }>;
	jobStatus: (jobId: string) => Promise<JobStatus | null>;
	purge: (kind: string, processed: string) => Promise<{ deleted: number }>;
	sources: Record<ScrapeSourceKind, ScrapeSourceApi>;
	/** Load the import status when the page opens instead of on Refresh. */
	statusOnOpen: boolean;
	submitText: (text: string) => Promise<TextPasteStart>;
}

export const SCRAPE_SOURCES: {
	description: string;
	kind: ScrapeSourceKind;
	title: string;
}[] = [
	{
		kind: "github",
		title: "GitHub stars",
		description:
			"Imports starred repos directly as entries. Process AI separately.",
	},
	{
		kind: "discord",
		title: "Discord",
		description:
			"Reads the full history of the configured channels, then sorts links with Claude into entries and news.",
	},
	{
		kind: "telegram",
		title: "Telegram",
		description:
			"Reads everything the relay holds (90 days), then sorts links with Claude into entries and news.",
	},
];

export const PURGE_KINDS = [
	"github",
	"discord",
	"telegram",
	"text-paste",
	"component-library",
	"feed",
	"reference",
	"trending",
] as const;

export const IMPORT_PRESETS = [1, 10, 50, 100, 200] as const;
export const BACKFILL_PRESETS = [5, 10, 25, 50] as const;

export const URL_DETECT_RE = /https?:\/\/[^\s<>"{}|^`[\]]+/g;

export const PIPELINE_ROWS: [keyof PipelineCounts, string][] = [
	["ingested", "links"],
	["waitingTriage", "waiting to sort"],
	["catalog", "sorted as catalog"],
	["news", "sorted as news"],
	["skipped", "skipped"],
	["extracted", "entries written"],
	["newsWritten", "news written"],
	["waitingExtract", "waiting for entry"],
	["waitingNews", "waiting for news"],
	["failed", "failed"],
];

/** How the status of a job looks as a badge. */
export function jobStatusBadge(status: string): BadgeState {
	if (status === "done") {
		return "good";
	}
	if (status === "running") {
		return "busy";
	}
	return status === "failed" ? "bad" : "waiting";
}

export function jobStatusClass(status: JobState) {
	if (status === "failed") {
		return "border-destructive/30 bg-destructive/10 text-destructive";
	}
	if (status === "done") {
		return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
	}
	return "border-border bg-muted text-muted-foreground";
}

/** What became of the pasted links: "2 new, 1 tried again, 3 already done". */
export function pastedLinksLabel(start: TextPasteStart): string {
	const parts: [number | undefined, string][] = [
		[start.newCount, "new"],
		[start.retryCount, "tried again"],
		[start.doneCount, "already done"],
		[start.waitingCount, "waiting in another import"],
	];
	return parts
		.filter(([count]) => count)
		.map(([count, label]) => `${count} ${label}`)
		.join(", ");
}

/** The distinct links in a pasted text. */
export function detectUrls(text: string): string[] {
	return [...new Set(text.match(URL_DETECT_RE) ?? [])];
}
