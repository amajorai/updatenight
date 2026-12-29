/**
 * The sources of one story, read and checked for an article: the story's own
 * address and the outlets listed under it, and nothing else.
 */
import { storyOutlet } from "@updatenight/types/story-match";
import type { PipelineDeps } from "../bulk/deps.ts";
import { skipsPageFetch } from "../bulk/news-rules.ts";
import { copiedShare } from "./copy-check.ts";
import {
	type CompileSource,
	MAX_SOURCES,
	MIN_SOURCE_CHARS,
	MIN_SOURCES,
	MIN_TOTAL_CHARS,
	SAME_TEXT_SHARE,
} from "./rules.ts";

export interface StoryLink {
	name?: string;
	postedAt?: Date | string;
	url: string;
}

/** What the compiler reads of a stored story. */
export interface StoredStory {
	_id: unknown;
	compileState?: {
		askedAt?: Date | string;
		asks?: number;
		skip?: string;
		sources?: number;
	};
	extraSources?: StoryLink[];
	postedAt?: Date | string;
	sourceName?: string;
	sourceUrl: string;
	title: string;
}

function webUrl(url: string): URL | null {
	try {
		const parsed = new URL(url);
		return parsed.protocol === "https:" || parsed.protocol === "http:"
			? parsed
			: null;
	} catch {
		return null;
	}
}

/** The links of a story, its own first, one per outlet. */
export function storyLinks(story: StoredStory): StoryLink[] {
	const links = new Map<string, StoryLink>();
	const all: StoryLink[] = [
		{ name: story.sourceName, postedAt: story.postedAt, url: story.sourceUrl },
		...(story.extraSources ?? []),
	];
	for (const link of all) {
		const parsed = webUrl(link.url);
		const outlet = parsed && (storyOutlet(link.url) || parsed.hostname);
		if (outlet && !links.has(outlet)) {
			links.set(outlet, link);
		}
	}
	return [...links.values()];
}

async function readSource(
	deps: PipelineDeps,
	story: StoredStory,
	link: StoryLink
): Promise<CompileSource | null> {
	if (skipsPageFetch(link.url)) {
		return null;
	}
	const page = await deps.fetchContent(link.url).catch(() => null);
	const text = page?.state === "ok" ? page.text.trim() : "";
	if (text.length < MIN_SOURCE_CHARS) {
		return null;
	}
	return {
		name: link.name?.trim() || new URL(link.url).hostname,
		postedAt: link.postedAt ? new Date(link.postedAt) : undefined,
		text,
		title: page?.meta.title?.trim() || story.title,
		url: link.url,
	};
}

/**
 * The sources an article can be written from, or null when they are too few
 * or say too little. A report another outlet posted again word for word
 * counts once.
 */
export async function readStorySources(
	deps: PipelineDeps,
	story: StoredStory
): Promise<CompileSource[] | null> {
	const read = await Promise.all(
		storyLinks(story)
			.slice(0, MAX_SOURCES)
			.map((link) => readSource(deps, story, link))
	);
	const sources: CompileSource[] = [];
	for (const source of read) {
		if (
			source &&
			!sources.some(
				(other) => copiedShare(source.text, other.text) > SAME_TEXT_SHARE
			)
		) {
			sources.push(source);
		}
	}
	const chars = sources.reduce((sum, { text }) => sum + text.length, 0);
	return sources.length >= MIN_SOURCES && chars >= MIN_TOTAL_CHARS
		? sources
		: null;
}
