import { describe, expect, test } from "bun:test";
import { AutoConfigError, loadAutoSettings } from "./config.ts";
import { DEFAULT_NEWS_FEEDS } from "./feeds.ts";
import { ageInDays, parseSearchAnswer } from "./youtube.ts";
import {
	isGenericName,
	judgeVideos,
	matchingVideos,
	roundupChannels,
	titleNames,
	type YoutubeVideo,
	youtubeQuery,
} from "./youtube-rules.ts";

const RULES = { minVideos: 5, minChannels: 3 };

function video(id: string, title: string, channel: string): YoutubeVideo {
	return { id, title, channelId: `UC${channel}`, channelName: channel };
}

function renderer(id: string, title: string, channel: string, age: string) {
	return {
		videoRenderer: {
			videoId: id,
			title: { runs: [{ text: title }] },
			ownerText: {
				runs: [
					{
						text: channel,
						navigationEndpoint: {
							browseEndpoint: { browseId: `UC${channel}` },
						},
					},
				],
			},
			publishedTimeText: { simpleText: age },
		},
	};
}

describe("YouTube answer", () => {
	test("ageInDays reads the relative upload time", () => {
		expect(ageInDays("4 days ago")).toBe(4);
		expect(ageInDays("Streamed 3 weeks ago")).toBe(21);
		expect(ageInDays("1 month ago")).toBe(30);
		expect(ageInDays("2 months ago")).toBe(60);
		expect(ageInDays("5 hours ago")).toBe(0);
		expect(ageInDays(undefined)).toBeNull();
		expect(ageInDays("Premieres soon")).toBeNull();
	});

	test("keeps the recent videos wherever they sit in the answer", () => {
		const answer = {
			contents: {
				twoColumnSearchResultsRenderer: {
					primaryContents: {
						sectionListRenderer: {
							contents: [
								{
									itemSectionRenderer: {
										contents: [
											renderer("a", "OpenClaw tutorial", "One", "4 days ago"),
											{
												shelfRenderer: {
													title: { simpleText: "People also watched" },
												},
											},
											renderer(
												"b",
												"Old OpenClaw video",
												"Two",
												"2 months ago"
											),
											renderer("c", "Live OpenClaw", "Three", ""),
										],
									},
								},
							],
						},
					},
				},
			},
		};
		expect(parseSearchAnswer(answer)).toEqual([
			{
				id: "a",
				title: "OpenClaw tutorial",
				channelId: "UCOne",
				channelName: "One",
			},
		]);
		expect(parseSearchAnswer(null)).toEqual([]);
	});
});

describe("trending rule", () => {
	test("a name matches with or without spaces and dashes", () => {
		expect(titleNames("I tried Open Claw for a week", "OpenClaw")).toBe(true);
		expect(titleNames("open-claw setup", "OpenClaw")).toBe(true);
		expect(titleNames("Hermes Agent review", "hermes-agent")).toBe(true);
		expect(titleNames("Openclawd is different", "OpenClaw")).toBe(false);
		expect(titleNames("anything", "")).toBe(false);
	});

	test("common words and short names are generic", () => {
		expect(isGenericName("agent")).toBe(true);
		expect(isGenericName("ui")).toBe(true);
		expect(isGenericName("plannotator")).toBe(false);
		expect(isGenericName("hermes agent")).toBe(false);
	});

	test("a generic name is searched with its owner, or not at all", () => {
		expect(youtubeQuery({ name: "plannotator", owner: "backnotprop" })).toBe(
			'"plannotator"'
		);
		expect(youtubeQuery({ name: "agent", owner: "acme" })).toBe(
			'"agent" "acme"'
		);
		expect(youtubeQuery({ name: "agent" })).toBeNull();
		expect(youtubeQuery({ name: "agent", owner: "ai" })).toBeNull();
	});

	test("five videos from three channels qualify", () => {
		const videos = [
			video("1", "OpenClaw in 10 minutes, AI agent setup", "A"),
			video("2", "OpenClaw vs Hermes agent", "A"),
			video("3", "My OpenClaw setup", "B"),
			video("4", "openclaw tips for Claude", "C"),
			video("5", "OpenClaw tool review", "C"),
			video("5", "OpenClaw tool review", "C"),
			video("6", "Something else entirely", "D"),
		];
		const verdict = judgeVideos(
			matchingVideos({ name: "OpenClaw" }, videos),
			RULES
		);
		expect(verdict).toMatchObject({
			videosFound: 5,
			channels: 3,
			qualified: true,
		});
	});

	test("many videos from too few channels do not qualify", () => {
		const videos = ["1", "2", "3", "4", "5", "6"].map((id) =>
			video(id, `OpenClaw tutorial part ${id}`, id === "1" ? "B" : "A")
		);
		const verdict = judgeVideos(
			matchingVideos({ name: "OpenClaw" }, videos),
			RULES
		);
		expect(verdict).toMatchObject({
			videosFound: 6,
			channels: 2,
			qualified: false,
		});
	});

	test("a generic name only counts videos that name the owner too", () => {
		const videos = [
			video("1", "Best AI agent tools", "A"),
			video("2", "Acme Agent walkthrough", "B"),
		];
		expect(
			matchingVideos({ name: "agent", owner: "acme" }, videos)
		).toHaveLength(1);
	});

	test("a video about an everyday thing with the same name does not count", () => {
		const videos = [
			video("1", "KL Rahul Plays Gully Cricket", "A"),
			video("2", "Gully Cricket: the browser game I built in Rust", "B"),
		];
		expect(
			matchingVideos({ name: "Gully Cricket" }, videos).map((item) => item.id)
		).toEqual(["2"]);
	});

	test("a one-word name only counts videos about software", () => {
		const videos = [
			video("1", "SURE (Official Music Video)", "A"),
			video("2", "Sure: the open source finance app, setup guide", "B"),
			video("3", "Make sure you watch this", "C"),
		];
		expect(
			matchingVideos({ name: "sure" }, videos).map((item) => item.id)
		).toEqual(["2"]);
	});

	test("channels that cover three or more tools are roundups and do not count", () => {
		const roundup = (id: string, tool: string) =>
			video(id, `${tool} explained, an AI tool`, "Roundup");
		const groups = [
			[roundup("r1", "Alpha"), video("a1", "Alpha AI demo", "A")],
			[roundup("r2", "Beta")],
			[roundup("r3", "Gamma")],
		];
		const roundups = roundupChannels(groups);
		expect([...roundups]).toEqual(["UCRoundup"]);
		const verdict = judgeVideos(
			groups[0] ?? [],
			{ minVideos: 1, minChannels: 1 },
			roundups
		);
		expect(verdict).toMatchObject({
			videosFound: 1,
			roundupVideos: 1,
			qualified: true,
		});
	});
});

describe("settings", () => {
	test("defaults: off, every 4 hours, 5 videos from 3 channels", () => {
		const settings = loadAutoSettings({});
		expect(settings).toMatchObject({
			enabled: false,
			intervalHours: 4,
			aiLimit: 120,
			trending: { minVideos: 5, minChannels: 3 },
		});
		expect(settings.feeds).toHaveLength(DEFAULT_NEWS_FEEDS.length);
	});

	test("reads every setting and adds extra feeds once", () => {
		const settings = loadAutoSettings({
			AUTO_SCRAPE_ENABLED: "true",
			AUTO_SCRAPE_INTERVAL_HOURS: "6",
			AUTO_SCRAPE_AI_LIMIT: "50",
			TRENDING_MIN_YOUTUBE_VIDEOS: "8",
			TRENDING_MIN_YOUTUBE_CHANNELS: "4",
			AUTO_SCRAPE_NEWS_FEEDS: `https://blog.example.com/rss, ${DEFAULT_NEWS_FEEDS[0]?.url}`,
		});
		expect(settings).toMatchObject({
			enabled: true,
			intervalHours: 6,
			aiLimit: 50,
			trending: { minVideos: 8, minChannels: 4 },
		});
		expect(settings.feeds).toHaveLength(DEFAULT_NEWS_FEEDS.length + 1);
	});

	test("a wrong value names its setting", () => {
		expect(() => loadAutoSettings({ AUTO_SCRAPE_ENABLED: "yes" })).toThrow(
			AutoConfigError
		);
		expect(() => loadAutoSettings({ AUTO_SCRAPE_INTERVAL_HOURS: "0" })).toThrow(
			"AUTO_SCRAPE_INTERVAL_HOURS"
		);
		expect(() =>
			loadAutoSettings({ TRENDING_MIN_YOUTUBE_VIDEOS: "2.5" })
		).toThrow("TRENDING_MIN_YOUTUBE_VIDEOS");
		expect(() =>
			loadAutoSettings({ AUTO_SCRAPE_NEWS_FEEDS: "http://example.com/rss" })
		).toThrow("AUTO_SCRAPE_NEWS_FEEDS");
	});
});
