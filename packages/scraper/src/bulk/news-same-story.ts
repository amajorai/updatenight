import {
	SAME_STORY_WINDOW_HOURS,
	StoryMatcher,
	storyOutlet,
} from "@updatenight/types/story-match";
import { canonicalizeUrl } from "./canonical-url.ts";
import type { PipelineDeps } from "./deps.ts";

/**
 * What the news stage knows of the stories already written: one story per
 * canonical source URL, its other outlets too, and the recent stories, so
 * the same story from a second outlet joins the first one ("Also covered
 * by") instead of showing twice in the feed.
 */
export interface NewsIndex {
	byUrl: Map<string, string>;
	matcher: StoryMatcher;
}

export interface StoryDraft {
	postedAt: Date;
	summary: string;
	title: string;
	url: string;
}

const HOUR_MS = 3_600_000;
/** Recent enough to be the same story as one written this run. */
const RECENT_MS = 2 * SAME_STORY_WINDOW_HOURS * HOUR_MS;

/** The key one story has per source URL. */
export function newsUrlKey(url: string): string {
	return canonicalizeUrl(url) ?? url;
}

interface StoredStory {
	_id: unknown;
	extraSources?: { url?: string }[];
	postedAt?: Date | string;
	sourceUrl?: string;
	status?: string;
	summary?: string;
	title?: string;
}

export async function loadNewsIndex(deps: PipelineDeps): Promise<NewsIndex> {
	const stored = (await deps.models.News.find({})
		.select({
			extraSources: 1,
			postedAt: 1,
			sourceUrl: 1,
			status: 1,
			summary: 1,
			title: 1,
		})
		.lean()) as StoredStory[];
	const byUrl = new Map<string, string>();
	const matcher = new StoryMatcher();
	const since = deps.now().getTime() - RECENT_MS;
	for (const story of stored) {
		const id = String(story._id);
		const key = canonicalizeUrl(String(story.sourceUrl ?? ""));
		if (key && !byUrl.has(key)) {
			byUrl.set(key, id);
		}
		const postedAt = story.postedAt ? new Date(story.postedAt) : null;
		if (
			story.status === "published" &&
			story.title &&
			story.sourceUrl &&
			postedAt &&
			postedAt.getTime() >= since
		) {
			matcher.add({
				id,
				title: story.title,
				summary: story.summary,
				outlet: storyOutlet(story.sourceUrl),
				postedAt,
			});
		}
	}
	// The links under "Also covered by" too, after every story has its own.
	for (const story of stored) {
		for (const { url } of story.extraSources ?? []) {
			const key = canonicalizeUrl(url ?? "");
			if (key && !byUrl.has(key)) {
				byUrl.set(key, String(story._id));
			}
		}
	}
	return { byUrl, matcher };
}

/** The id of a story another outlet already wrote about this, or null. */
export function findSameStory(
	index: NewsIndex,
	story: StoryDraft
): string | null {
	const match = index.matcher.findSame({
		id: `new:${story.url}`,
		title: story.title,
		summary: story.summary,
		outlet: storyOutlet(story.url),
		postedAt: story.postedAt,
	});
	return match?.id ?? null;
}

export function rememberStory(
	index: NewsIndex,
	id: string,
	story: StoryDraft
): void {
	index.byUrl.set(newsUrlKey(story.url), id);
	index.matcher.add({
		id,
		title: story.title,
		summary: story.summary,
		outlet: storyOutlet(story.url),
		postedAt: story.postedAt,
	});
}

/** Lists a second outlet under the story it repeats. */
export async function addExtraSource(
	deps: PipelineDeps,
	keptId: string,
	source: { name: string; postedAt: Date; url: string }
): Promise<void> {
	await deps.models.News.updateOne(
		{ _id: keptId, "extraSources.url": { $ne: source.url } },
		{ $push: { extraSources: source } }
	);
}
