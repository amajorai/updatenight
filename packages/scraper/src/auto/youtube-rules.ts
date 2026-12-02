/**
 * The rule that decides whether a tool is trending on YouTube: enough
 * recent videos name it in their title, from enough different channels.
 * Pure: the videos come from youtube.ts, the thresholds from config.ts.
 */
import type { TrendingRules } from "./config.ts";

/** One video of a YouTube search, as far as the rule needs it. */
export interface YoutubeVideo {
	channelId: string;
	channelName: string;
	id: string;
	title: string;
}

export interface YoutubeVerdict {
	/** Different channels among the matching videos. */
	channels: number;
	qualified: boolean;
	/** Matching videos left out because their channel is a roundup channel. */
	roundupVideos: number;
	/** The matching videos, roundups too, at most MAX_KEPT_VIDEOS, for the record. */
	videos: YoutubeVideo[];
	/** Videos whose title names the tool, from channels that are no roundups. */
	videosFound: number;
}

/** Matching videos kept with a candidate as its evidence. */
export const MAX_KEPT_VIDEOS = 20;

const MARKS_RE = /[̀-ͯ]/g;
const NOT_WORD_RE = /[^a-z0-9]+/g;
const SHORT_NAME = 3;

/**
 * Names that are also everyday words in video titles. A video only counts
 * for such a tool when its title names the owner too.
 */
const GENERIC_NAMES = new Set([
	"agent",
	"agents",
	"ai",
	"api",
	"app",
	"apps",
	"assistant",
	"awesome",
	"bot",
	"browser",
	"build",
	"chat",
	"cli",
	"cloud",
	"code",
	"core",
	"data",
	"demo",
	"desktop",
	"dev",
	"docs",
	"editor",
	"engine",
	"flow",
	"framework",
	"free",
	"guide",
	"kit",
	"lab",
	"labs",
	"learn",
	"lib",
	"llm",
	"local",
	"mcp",
	"memory",
	"model",
	"models",
	"notes",
	"open",
	"platform",
	"plugin",
	"plugins",
	"project",
	"prompt",
	"prompts",
	"sdk",
	"search",
	"server",
	"skills",
	"studio",
	"terminal",
	"test",
	"tool",
	"tools",
	"tutorial",
	"ui",
	"voice",
	"web",
	"workflow",
	"workflows",
]);

/** Lowercase words of a text: accents dropped, every other sign a space. */
export function words(text: string): string[] {
	return text
		.normalize("NFKD")
		.replace(MARKS_RE, "")
		.toLowerCase()
		.replace(NOT_WORD_RE, " ")
		.trim()
		.split(" ")
		.filter(Boolean);
}

/** Whether a name on its own says too little to find videos about the tool. */
export function isGenericName(name: string): boolean {
	const parts = words(name);
	if (parts.length !== 1) {
		return parts.length === 0;
	}
	const only = parts[0] ?? "";
	return only.length <= SHORT_NAME || GENERIC_NAMES.has(only);
}

/**
 * Whether the words of `name` stand next to each other in `title`. A name
 * written as one word matches its spaced form and the other way round
 * ("OpenClaw", "open claw", "open-claw").
 */
export function titleNames(title: string, name: string): boolean {
	const joined = words(name).join("");
	if (!joined) {
		return false;
	}
	const found = words(title);
	for (let start = 0; start < found.length; start++) {
		let run = "";
		for (let end = start; end < found.length; end++) {
			run += found[end];
			if (run === joined) {
				return true;
			}
			if (run.length >= joined.length) {
				break;
			}
		}
	}
	return false;
}

export interface NamedTool {
	name: string;
	/** The GitHub owner or the maker; needed in the title for a generic name. */
	owner?: string;
}

/**
 * The YouTube search for a tool, or null when its name is generic and no
 * owner is known that could tell its videos from all the others.
 */
export function youtubeQuery(tool: NamedTool): string | null {
	const name = words(tool.name).join(" ");
	if (!name) {
		return null;
	}
	if (!isGenericName(tool.name)) {
		return `"${name}"`;
	}
	const owner = words(tool.owner ?? "").join(" ");
	if (!owner || isGenericName(owner) || owner === name) {
		return null;
	}
	return `"${name}" "${owner}"`;
}

/**
 * Words that place a video in software. Tool names are often everyday
 * words ("sure", "Gully Cricket"), so a video only counts when its title
 * also says it is about software.
 */
const TECH_WORDS = new Set([
	"agent",
	"agentic",
	"agents",
	"ai",
	"api",
	"app",
	"automation",
	"browser",
	"ci",
	"database",
	"deepseek",
	"devops",
	"docker",
	"editor",
	"extension",
	"framework",
	"library",
	"llama",
	"macos",
	"model",
	"models",
	"qwen",
	"server",
	"stars",
	"windows",
	"chatgpt",
	"claude",
	"cli",
	"code",
	"coding",
	"copilot",
	"cursor",
	"demo",
	"dev",
	"developer",
	"developers",
	"devs",
	"gemini",
	"git",
	"github",
	"gpt",
	"install",
	"javascript",
	"linux",
	"llm",
	"llms",
	"mcp",
	"n8n",
	"ollama",
	"openai",
	"opensource",
	"plugin",
	"programming",
	"python",
	"react",
	"repo",
	"rust",
	"saas",
	"sdk",
	"selfhosted",
	"setup",
	"skill",
	"skills",
	"software",
	"terminal",
	"tool",
	"tools",
	"tutorial",
	"typescript",
	"vibe",
	"workflow",
]);

function hasTechContext(title: string): boolean {
	const found = words(title);
	return (
		found.some((word) => TECH_WORDS.has(word)) ||
		titleNames(title, "open source")
	);
}

/** Whether a video is about the tool, judged by its title. */
export function isAbout(video: YoutubeVideo, tool: NamedTool): boolean {
	if (!titleNames(video.title, tool.name)) {
		return false;
	}
	if (!hasTechContext(video.title)) {
		return false;
	}
	return !isGenericName(tool.name) || titleNames(video.title, tool.owner ?? "");
}

/** The key of a video's channel: its id, else its name. */
export function channelKey(video: YoutubeVideo): string {
	return video.channelId || video.channelName;
}

/** The videos about `tool`, each once, in search order. */
export function matchingVideos(
	tool: NamedTool,
	videos: readonly YoutubeVideo[]
): YoutubeVideo[] {
	const seen = new Set<string>();
	return videos.filter((video) => {
		if (seen.has(video.id) || !isAbout(video, tool)) {
			return false;
		}
		seen.add(video.id);
		return true;
	});
}

/** Different tools a channel must cover to count as a trending roundup. */
export const ROUNDUP_MIN_TOOLS = 3;

/**
 * Channels that make a video about nearly every trending repo (roundups,
 * generated repo reviews). Their videos say nothing about one tool, so a
 * channel found among the videos of ROUNDUP_MIN_TOOLS or more different
 * tools does not count. `groups` holds the matching videos of each tool.
 */
export function roundupChannels(
	groups: readonly (readonly YoutubeVideo[])[]
): Set<string> {
	const tools = new Map<string, number>();
	for (const group of groups) {
		for (const key of new Set(group.map(channelKey))) {
			tools.set(key, (tools.get(key) ?? 0) + 1);
		}
	}
	return new Set(
		[...tools]
			.filter(([, count]) => count >= ROUNDUP_MIN_TOOLS)
			.map(([key]) => key)
	);
}

/**
 * Applies the thresholds to the matching videos of a tool, leaving out the
 * videos of roundup channels.
 */
export function judgeVideos(
	matching: readonly YoutubeVideo[],
	rules: TrendingRules,
	roundups: ReadonlySet<string> = new Set()
): YoutubeVerdict {
	const counted = matching.filter((video) => !roundups.has(channelKey(video)));
	const channels = new Set(counted.map(channelKey)).size;
	return {
		videosFound: counted.length,
		channels,
		roundupVideos: matching.length - counted.length,
		qualified:
			counted.length >= rules.minVideos && channels >= rules.minChannels,
		// Counted videos first, so the evidence shown leads with them.
		videos: [
			...counted,
			...matching.filter((video) => roundups.has(channelKey(video))),
		].slice(0, MAX_KEPT_VIDEOS),
	};
}
