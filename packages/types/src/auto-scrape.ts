/**
 * What the admin Scrape page shows of the automatic scrape (news feeds and
 * YouTube-checked trending tools), as JSON: every date an ISO string.
 * Built by packages/scraper/src/auto/status.ts.
 */

export type TrendingCandidateState =
	| "waiting"
	| "qualified"
	| "rejected"
	| "known"
	| "generic";

export interface AutoScrapeVideo {
	channelName: string;
	id: string;
	title: string;
}

export interface AutoScrapeCandidate {
	channels: number;
	checkedAt?: string;
	checks: number;
	firstSeenAt: string;
	lastError?: string;
	lastSeenAt: string;
	name: string;
	owner?: string;
	qualifiedAt?: string;
	/** Matching videos left out as roundups (channels covering every trending repo). */
	roundupVideos: number;
	signal: number;
	source: string;
	state: TrendingCandidateState;
	url: string;
	videos: AutoScrapeVideo[];
	videosFound: number;
}

/** One automatic run, with the counts of each step that got that far. */
export interface AutoScrapeRun {
	/** Articles of our own: asked for, but the AI or a source broke. */
	articlesFailed?: number;
	/** Articles the AI wrote that did not pass the checks. */
	articlesRefused?: number;
	articlesWritten?: number;
	completedAt?: string;
	createdAt?: string;
	entriesWritten?: number;
	errors: string[];
	/** Entries and news written by the AI stages. */
	extractedCount: number;
	feedErrors: string[];
	id: string;
	newsWritten?: number;
	qualifiedTools?: number;
	retryAt?: string;
	searchedTools?: number;
	status: string;
	stories?: number;
	trigger?: string;
}

export interface AutoScrapeSettingsView {
	aiLimit: number;
	candidateDays: number;
	enabled: boolean;
	feeds: string[];
	intervalHours: number;
	maxChecksPerRun: number;
	minChannels: number;
	minVideos: number;
}

export interface AutoScrapeStatus {
	ai: { backend: string; error?: string; model?: string; ready: boolean };
	candidates: AutoScrapeCandidate[];
	/** Set when a setting is wrong; nothing runs until it is fixed. */
	configError?: string;
	nextRunAt?: string;
	runs: AutoScrapeRun[];
	settings?: AutoScrapeSettingsView;
}
