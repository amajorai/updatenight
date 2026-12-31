/**
 * Step 2 of the automatic scrape: gather the tools trending on GitHub and
 * Show HN, and let a tool through only when YouTube shows people make
 * videos about it (TRENDING_MIN_YOUTUBE_VIDEOS recent videos from
 * TRENDING_MIN_YOUTUBE_CHANNELS channels, leaving out the roundup
 * channels that cover every trending repo). A tool without enough videos
 * yet is checked again on later runs, for CANDIDATE_DAYS after it was
 * first seen. Qualified tools go on as source messages of kind "trending".
 */

import type { SourceMessage } from "../bulk/shares.ts";
import { errorMessage } from "../error-text.ts";
import type {
	CandidateStore,
	CandidateUpdate,
	StoredCandidate,
} from "./candidate-store.ts";
import type { TrendingRules } from "./config.ts";
import type { TrendingCandidateInput } from "./trending-sources.ts";
import {
	judgeVideos,
	matchingVideos,
	roundupChannels,
	type YoutubeVideo,
	youtubeQuery,
} from "./youtube-rules.ts";

/** Days a candidate keeps being checked before it counts as not trending. */
export const CANDIDATE_DAYS = 14;
/** Hours before a candidate without enough videos is searched again. */
export const RECHECK_HOURS = 20;
/** YouTube searches in one run at most, strongest candidates first. */
export const MAX_CHECKS_PER_RUN = 40;
/** Pause between two YouTube searches, to stay a polite visitor. */
export const SEARCH_PAUSE_MS = 1500;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const SHOWN_VIDEOS = 3;

export interface TrendingStepStats {
	/** Candidates whose name is too common to search for. */
	generic: number;
	/** Candidates already in the catalog, never searched. */
	known: number;
	qualified: number;
	/** Candidates that ran out of days without enough videos. */
	retired: number;
	/** Channels left out as roundups (a video about nearly every trending repo). */
	roundupChannels: number;
	searchErrors: number;
	searched: number;
	/** Candidates seen on the trending lists this run. */
	seen: number;
	sourceErrors: string[];
}

export interface TrendingStepDeps {
	/** Whether the catalog already has an entry for one of the URLs. */
	inCatalog: (url: string) => boolean;
	/** Stores the qualified tools; they wait on until this is done. */
	keep: (messages: readonly SourceMessage[]) => Promise<void>;
	now: Date;
	pause: (ms: number) => Promise<void>;
	rules: TrendingRules;
	searchVideos: (query: string) => Promise<YoutubeVideo[]>;
	store: CandidateStore;
}

function isDue(candidate: StoredCandidate, now: Date): boolean {
	const checked = candidate.checkedAt?.getTime();
	return (
		checked === undefined || now.getTime() - checked >= RECHECK_HOURS * HOUR_MS
	);
}

const SOURCE_LABEL: Record<StoredCandidate["source"], string> = {
	"github-trending": "GitHub trending",
	"show-hn": "Show HN",
};

const SIGNAL_LABEL: Record<StoredCandidate["source"], string> = {
	"github-trending": "stars in the trending period",
	"show-hn": "points",
};

/** The source message of a qualified tool; its text carries the evidence. */
export function qualifiedToSource(
	candidate: StoredCandidate,
	now: Date
): SourceMessage {
	const examples = candidate.videos
		.filter((video) => video.channelName)
		.slice(0, SHOWN_VIDEOS)
		.map((video) => `"${video.title}" (${video.channelName || "YouTube"})`)
		.join("; ");
	const text = [
		[candidate.name, candidate.description].filter(Boolean).join(": "),
		`Trending on ${SOURCE_LABEL[candidate.source]} (${candidate.signal} ${SIGNAL_LABEL[candidate.source]}).`,
		`${candidate.videosFound} YouTube videos from ${candidate.channels} channels in the last 30 days${examples ? `, such as ${examples}` : ""}.`,
	].join("\n");
	return {
		kind: "trending",
		id: `trending:${candidate.url}`,
		channelName: `trending-${candidate.source}`,
		date: now,
		text,
		embeds: [
			{
				title: candidate.name,
				description: candidate.description,
				siteName: SOURCE_LABEL[candidate.source],
				url: candidate.url,
			},
		],
		onlyUrl: candidate.url,
	};
}

interface Searched {
	candidate: StoredCandidate;
	matching: YoutubeVideo[];
	query: string;
}

/** Searches YouTube for one candidate; null when it cannot or need not be judged. */
async function search(
	deps: TrendingStepDeps,
	candidate: StoredCandidate,
	stats: TrendingStepStats
): Promise<Searched | null> {
	const query = youtubeQuery(candidate);
	if (!query) {
		stats.generic++;
		await deps.store.save(candidate.url, {
			state: "generic",
			checkedAt: deps.now,
		});
		return null;
	}
	stats.searched++;
	try {
		const videos = await deps.searchVideos(query);
		return { candidate, query, matching: matchingVideos(candidate, videos) };
	} catch (error) {
		stats.searchErrors++;
		await deps.store.save(candidate.url, {
			checkedAt: deps.now,
			lastError: errorMessage(error),
		});
		return null;
	}
}

interface Qualified {
	candidate: StoredCandidate;
	update: CandidateUpdate;
}

/**
 * Records the verdict of one searched candidate. A qualified one is answered
 * and not recorded yet: that comes after it is stored.
 */
async function judge(
	deps: TrendingStepDeps,
	searched: Searched,
	roundups: ReadonlySet<string>,
	stats: TrendingStepStats
): Promise<Qualified | null> {
	const { candidate } = searched;
	const verdict = judgeVideos(searched.matching, deps.rules, roundups);
	const update = {
		checkedAt: deps.now,
		checks: candidate.checks + 1,
		query: searched.query,
		videosFound: verdict.videosFound,
		channels: verdict.channels,
		roundupVideos: verdict.roundupVideos,
		videos: verdict.videos,
		...(verdict.qualified
			? { state: "qualified" as const, qualifiedAt: deps.now }
			: {}),
	};
	if (!verdict.qualified) {
		await deps.store.save(candidate.url, update, "lastError");
		return null;
	}
	stats.qualified++;
	return { candidate, update };
}

/**
 * The roundup channels: those among the videos of ROUNDUP_MIN_TOOLS tools,
 * counting the searches of this run and the stored videos of the others.
 */
async function findRoundups(
	deps: TrendingStepDeps,
	searched: readonly Searched[]
): Promise<Set<string>> {
	const fresh = new Map(
		searched.map((item) => [item.candidate.url, item.matching])
	);
	const since = new Date(deps.now.getTime() - CANDIDATE_DAYS * DAY_MS);
	const stored = (await deps.store.recentVideos(since)).filter(
		(item) => !fresh.has(item.url)
	);
	return roundupChannels([
		...fresh.values(),
		...stored.map((item) => item.videos),
	]);
}

export async function collectTrendingTools(
	deps: TrendingStepDeps,
	seen: readonly TrendingCandidateInput[],
	sourceErrors: string[]
): Promise<{ messages: SourceMessage[]; stats: TrendingStepStats }> {
	const stats: TrendingStepStats = {
		seen: seen.length,
		known: 0,
		generic: 0,
		searched: 0,
		searchErrors: 0,
		qualified: 0,
		retired: 0,
		roundupChannels: 0,
		sourceErrors,
	};
	await deps.store.seen(seen, deps.now);
	stats.retired = await deps.store.retire(
		new Date(deps.now.getTime() - CANDIDATE_DAYS * DAY_MS)
	);
	const due: StoredCandidate[] = [];
	for (const candidate of await deps.store.waiting()) {
		if (deps.inCatalog(candidate.url)) {
			stats.known++;
			await deps.store.save(candidate.url, { state: "known" });
		} else if (isDue(candidate, deps.now) && due.length < MAX_CHECKS_PER_RUN) {
			due.push(candidate);
		}
	}
	const searched: Searched[] = [];
	for (const [index, candidate] of due.entries()) {
		if (index > 0) {
			await deps.pause(SEARCH_PAUSE_MS);
		}
		const found = await search(deps, candidate, stats);
		if (found) {
			searched.push(found);
		}
	}
	const roundups = await findRoundups(deps, searched);
	stats.roundupChannels = roundups.size;
	const qualified: Qualified[] = [];
	for (const item of searched) {
		const passed = await judge(deps, item, roundups, stats);
		if (passed) {
			qualified.push(passed);
		}
	}
	const messages = qualified.map(({ candidate, update }) =>
		qualifiedToSource({ ...candidate, ...update }, deps.now)
	);
	// Stored first: a run that stops here finds them waiting the next time,
	// and storing one again does nothing.
	await deps.keep(messages);
	for (const { candidate, update } of qualified) {
		await deps.store.save(candidate.url, update, "lastError");
	}
	return { messages, stats };
}
