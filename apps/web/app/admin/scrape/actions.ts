"use server";

import type { AutoScrapeStatus } from "@updatenight/types";
import { sendJson } from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";

export interface TriggerResult {
	jobId: string;
	newUrls?: number;
	total?: number;
}

export interface ImportJob {
	jobId: string;
}

export interface ComponentLibraryImportInput {
	componentsUrl: string;
	homepageUrl?: string;
	name: string;
	repoUrl?: string;
}

export async function importComponentLibrary(
	input: ComponentLibraryImportInput
): Promise<ImportJob> {
	return await sendJson<ImportJob>(
		"/api/admin/scrape/component-library",
		"POST",
		input
	);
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

interface ScrapeJobRecord {
	_id: string;
	createdAt?: string;
	errors: string[];
	extractedCount: number;
	inputSize: number;
	sourceKind: string;
	status: string;
}

export async function fetchScrapeStatus() {
	const status = await serverFetch<{
		pipeline?: PipelineCounts | null;
		rawSources: Record<string, { processed: number; unprocessed: number }>;
		entries: Record<string, number>;
		news: Record<string, number>;
		recentJobs?: ScrapeJobRecord[];
	}>("/api/admin/scrape/status");
	// The API sends lean Mongo documents, so the job id arrives as _id.
	return {
		...status,
		recentJobs: (status.recentJobs ?? []).map(({ _id, ...job }) => ({
			...job,
			id: String(_id),
		})),
	};
}

export async function importGithubStars(count: number): Promise<ImportJob> {
	return await sendJson<ImportJob>("/api/admin/scrape/github-import", "POST", {
		count,
	});
}

export async function triggerGithubScrape(): Promise<TriggerResult> {
	return await serverFetch<TriggerResult>("/api/admin/scrape/github-trigger", {
		method: "POST",
	});
}

export async function importDiscord(count: number): Promise<ImportJob> {
	return await sendJson<ImportJob>("/api/admin/scrape/discord-import", "POST", {
		count,
	});
}

export async function triggerDiscordScrape(): Promise<TriggerResult> {
	return await serverFetch<TriggerResult>("/api/admin/scrape/discord-trigger", {
		method: "POST",
	});
}

export async function importTelegram(count: number): Promise<ImportJob> {
	return await sendJson<ImportJob>(
		"/api/admin/scrape/telegram-import",
		"POST",
		{ count }
	);
}

export async function triggerTelegramScrape(): Promise<TriggerResult> {
	return await serverFetch<TriggerResult>(
		"/api/admin/scrape/telegram-trigger",
		{
			method: "POST",
		}
	);
}

export async function fetchImageBackfillStats() {
	return await serverFetch<{
		total: number;
		missingOg: number;
		missingShot: number;
	}>("/api/admin/scrape/image-backfill/stats");
}

export async function runImageBackfill(
	limit: number
): Promise<{ processed: number; updated: number; errors: number }> {
	return await sendJson<{
		processed: number;
		updated: number;
		errors: number;
	}>("/api/admin/scrape/image-backfill", "POST", { limit });
}

export async function purgeRawSources(
	kind: string,
	processed: string
): Promise<{ ok: boolean; deleted: number }> {
	return await sendJson<{ ok: boolean; deleted: number }>(
		"/api/admin/scrape/raw-sources/purge",
		"POST",
		{ kind, processed }
	);
}

/** A text paste job and what became of the pasted links, see packages/api/src/lib/pasted-links.ts. */
export interface TextPasteJob extends ImportJob {
	doneCount: number;
	newCount: number;
	retryCount: number;
	urlCount: number;
	waitingCount: number;
}

export async function submitTextPaste(text: string): Promise<TextPasteJob> {
	return await sendJson<TextPasteJob>("/api/admin/scrape/text-paste", "POST", {
		text,
	});
}

export async function getJobStatus(jobId: string): Promise<{
	status: "queued" | "running" | "done" | "failed";
	extractedCount: number;
	errors: string[];
} | null> {
	try {
		return await serverFetch<{
			status: "queued" | "running" | "done" | "failed";
			extractedCount: number;
			errors: string[];
		}>(`/api/admin/jobs/${jobId}`);
	} catch {
		return null;
	}
}

export async function fetchAutoScrapeStatus(): Promise<AutoScrapeStatus> {
	return await serverFetch<AutoScrapeStatus>("/api/admin/scrape/auto");
}

export async function runAutoScrapeNow(): Promise<ImportJob> {
	return await serverFetch<ImportJob>("/api/admin/scrape/auto/run", {
		method: "POST",
	});
}
