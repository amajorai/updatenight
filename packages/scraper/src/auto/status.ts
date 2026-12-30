/**
 * What the admin Scrape page shows about the automatic scrape: its
 * settings, whether the AI backend can run here, the next run, the last
 * runs and the trending candidates with their YouTube counts.
 */
import type {
	AutoScrapeCandidate,
	AutoScrapeRun,
	AutoScrapeStatus,
} from "@updatenight/types";
import { aiBackendUsable } from "../bulk/claude-login.ts";
import { errorMessage } from "../error-text.ts";
import { loadAutoSettings } from "./config.ts";
import { AUTO_SOURCE_KIND, nextAutoRunAt } from "./run.ts";
import { CANDIDATE_DAYS, MAX_CHECKS_PER_RUN } from "./trending-step.ts";

const SHOWN_RUNS = 8;
const SHOWN_CANDIDATES = 40;
const SHOWN_VIDEOS = 5;

// biome-ignore lint/suspicious/noExplicitAny: mongoose models and lean rows
type Loose = any;

function iso(value: unknown): string | undefined {
	if (!value) {
		return;
	}
	const date = new Date(value as string);
	return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function count(value: unknown): number | undefined {
	return typeof value === "number" ? value : undefined;
}

export function runView(job: Loose): AutoScrapeRun {
	const stats = job.stats ?? {};
	return {
		id: String(job._id),
		status: String(job.status ?? ""),
		trigger: stats.trigger,
		createdAt: iso(job.createdAt),
		completedAt: iso(job.completedAt),
		retryAt: iso(job.retryAt),
		errors: job.errors ?? [],
		extractedCount: job.extractedCount ?? 0,
		feedErrors: stats.feeds?.feedErrors ?? [],
		stories: count(stats.feeds?.stories),
		searchedTools: count(stats.trending?.searched),
		qualifiedTools: count(stats.trending?.qualified),
		newsWritten: count(stats.ai?.news?.written),
		entriesWritten: count(stats.ai?.extract?.written),
		articlesWritten: count(stats.compiled?.compiled),
		articlesRefused: count(stats.compiled?.refused),
		articlesFailed: count(stats.compiled?.failed),
	};
}

export function candidateView(row: Loose): AutoScrapeCandidate {
	return {
		url: row.url,
		name: row.name,
		owner: row.owner,
		source: row.source,
		signal: row.signal ?? 0,
		state: row.state ?? "waiting",
		videosFound: row.videosFound ?? 0,
		channels: row.channels ?? 0,
		roundupVideos: row.roundupVideos ?? 0,
		checks: row.checks ?? 0,
		firstSeenAt: iso(row.firstSeenAt) ?? "",
		lastSeenAt: iso(row.lastSeenAt) ?? "",
		checkedAt: iso(row.checkedAt),
		qualifiedAt: iso(row.qualifiedAt),
		lastError: row.lastError,
		videos: (row.videos ?? []).slice(0, SHOWN_VIDEOS).map((video: Loose) => ({
			id: video.id,
			title: video.title,
			channelName: video.channelName ?? "",
		})),
	};
}

async function describeAi(): Promise<AutoScrapeStatus["ai"]> {
	try {
		const ai = await import("@updatenight/ai");
		const backend = ai.resolveAiBackend();
		return {
			backend: backend.kind,
			ready: aiBackendUsable(backend.kind),
			...(backend.kind === "opencode" ? { model: backend.model } : {}),
		};
	} catch (error) {
		return {
			backend: process.env.AI_BACKEND?.trim() || "claude",
			ready: false,
			error: errorMessage(error),
		};
	}
}

/** `models` come from a connected database. */
export async function autoScrapeStatus(models: {
	ScrapeJob: Loose;
	TrendingCandidate: Loose;
}): Promise<AutoScrapeStatus> {
	const [ai, runs, candidates] = await Promise.all([
		describeAi(),
		models.ScrapeJob.find({ sourceKind: AUTO_SOURCE_KIND })
			.sort({ createdAt: -1 })
			.limit(SHOWN_RUNS)
			.lean(),
		models.TrendingCandidate.find({})
			.sort({ lastSeenAt: -1, signal: -1 })
			.limit(SHOWN_CANDIDATES)
			.lean(),
	]);
	const status: AutoScrapeStatus = {
		ai,
		runs: runs.map(runView),
		candidates: candidates.map(candidateView),
	};
	try {
		const settings = loadAutoSettings();
		status.settings = {
			enabled: settings.enabled,
			intervalHours: settings.intervalHours,
			aiLimit: settings.aiLimit,
			feeds: settings.feeds.map((feed) => feed.name),
			minVideos: settings.trending.minVideos,
			minChannels: settings.trending.minChannels,
			maxChecksPerRun: MAX_CHECKS_PER_RUN,
			candidateDays: CANDIDATE_DAYS,
		};
		if (settings.enabled) {
			status.nextRunAt = (
				await nextAutoRunAt(models.ScrapeJob, settings)
			).toISOString();
		}
	} catch (error) {
		status.configError = errorMessage(error);
	}
	return status;
}
