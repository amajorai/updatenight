/**
 * Settings of the automatic scrape, read from the environment. A wrong
 * value throws AutoConfigError with the name of the setting: a run never
 * starts on a guess.
 *
 * - AUTO_SCRAPE_ENABLED=true            the server starts a run by itself
 * - AUTO_SCRAPE_INTERVAL_HOURS=4        hours between two runs (1 to 168)
 * - AUTO_SCRAPE_AI_LIMIT=120            most items each AI stage takes per run
 * - AUTO_SCRAPE_NEWS_FEEDS=url,url      feeds read on top of the built-in list
 * - AUTO_SCRAPE_MAKERS_SWEEP=true       each run also links the maker of every
 *                                       older tool that has none (off by default)
 * - TRENDING_MIN_YOUTUBE_VIDEOS=5       videos a trending tool needs
 * - TRENDING_MIN_YOUTUBE_CHANNELS=3     channels those videos must come from
 */
import { DEFAULT_NEWS_FEEDS, feedFromUrl, type NewsFeed } from "./feeds.ts";

export interface TrendingRules {
	/** Channels the counted videos must come from, so one channel cannot qualify a tool. */
	minChannels: number;
	/** Videos about a tool, uploaded in the last 30 days, that qualify it. */
	minVideos: number;
}

export interface AutoSettings {
	/** Most items each AI stage (triage, extract, news) takes per run. */
	aiLimit: number;
	enabled: boolean;
	feeds: NewsFeed[];
	intervalHours: number;
	/**
	 * Whether a run sweeps the older tools that have no maker. Off unless
	 * AUTO_SCRAPE_MAKERS_SWEEP=true, so a deploy does not start a backfill of
	 * every stored tool by itself; new tools get their maker when written.
	 */
	makersSweep?: boolean;
	trending: TrendingRules;
}

export class AutoConfigError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "AutoConfigError";
	}
}

type Env = Record<string, string | undefined>;

const MAX_EXTRA_FEEDS = 40;

function setting(source: Env, name: string): string {
	return source[name]?.trim() ?? "";
}

function wholeNumber(
	source: Env,
	name: string,
	fallback: number,
	range: { max: number; min: number }
): number {
	const raw = setting(source, name);
	if (!raw) {
		return fallback;
	}
	const value = Number(raw);
	if (!(Number.isInteger(value) && value >= range.min && value <= range.max)) {
		throw new AutoConfigError(
			`${name} must be a whole number from ${range.min} to ${range.max}`
		);
	}
	return value;
}

function extraFeeds(source: Env): NewsFeed[] {
	const urls = setting(source, "AUTO_SCRAPE_NEWS_FEEDS")
		.split(",")
		.map((url) => url.trim())
		.filter(Boolean);
	if (urls.length > MAX_EXTRA_FEEDS) {
		throw new AutoConfigError(
			`AUTO_SCRAPE_NEWS_FEEDS holds more than ${MAX_EXTRA_FEEDS} feeds`
		);
	}
	return urls.map((url) => {
		const feed = feedFromUrl(url);
		if (!feed) {
			throw new AutoConfigError(
				"AUTO_SCRAPE_NEWS_FEEDS must be a comma list of https feed addresses"
			);
		}
		return feed;
	});
}

function allFeeds(source: Env): NewsFeed[] {
	const feeds = new Map<string, NewsFeed>();
	for (const feed of [...DEFAULT_NEWS_FEEDS, ...extraFeeds(source)]) {
		if (!feeds.has(feed.url)) {
			feeds.set(feed.url, feed);
		}
	}
	return [...feeds.values()];
}

export function loadAutoSettings(source: Env = process.env): AutoSettings {
	const enabledRaw = setting(source, "AUTO_SCRAPE_ENABLED");
	if (enabledRaw && enabledRaw !== "true" && enabledRaw !== "false") {
		throw new AutoConfigError("AUTO_SCRAPE_ENABLED must be true or false");
	}
	const makersRaw = setting(source, "AUTO_SCRAPE_MAKERS_SWEEP");
	if (makersRaw && makersRaw !== "true" && makersRaw !== "false") {
		throw new AutoConfigError("AUTO_SCRAPE_MAKERS_SWEEP must be true or false");
	}
	return {
		enabled: enabledRaw === "true",
		makersSweep: makersRaw === "true",
		intervalHours: wholeNumber(source, "AUTO_SCRAPE_INTERVAL_HOURS", 4, {
			min: 1,
			max: 168,
		}),
		aiLimit: wholeNumber(source, "AUTO_SCRAPE_AI_LIMIT", 120, {
			min: 1,
			max: 2000,
		}),
		feeds: allFeeds(source),
		trending: {
			minVideos: wholeNumber(source, "TRENDING_MIN_YOUTUBE_VIDEOS", 5, {
				min: 1,
				max: 20,
			}),
			minChannels: wholeNumber(source, "TRENDING_MIN_YOUTUBE_CHANNELS", 3, {
				min: 1,
				max: 20,
			}),
		},
	};
}
