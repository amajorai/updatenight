/**
 * Lists the outlets whose report of a story the feed step dropped as a
 * repeat under the story it repeats. Without this a dropped report leaves
 * only a count, and a story seldom has a second source to compile from.
 */
import {
	SAME_STORY_WINDOW_HOURS,
	StoryMatcher,
	storyOutlet,
} from "@updatenight/types/story-match";
import { type FeedStory, sameStory, titleWords } from "../auto/feeds.ts";
import { canonicalizeUrl } from "../bulk/canonical-url.ts";
import type { PipelineDeps } from "../bulk/deps.ts";
import { addExtraSource } from "../bulk/news-same-story.ts";
import type { StoredStory } from "./sources.ts";

const HOUR_MS = 3_600_000;
const WINDOW_MS = SAME_STORY_WINDOW_HOURS * HOUR_MS;
/** Repeats stay in a feed for days; older stories cannot match them. */
const STORY_AGE_MS = 8 * 24 * HOUR_MS;
/**
 * How alike the words of title and summary must be when the titles already
 * share most of their words. Lower than the threshold for the words alone:
 * the title rule keeps two releases of one company apart.
 */
export const REPEAT_THRESHOLD = 0.4;

interface Story extends StoredStory {
	postedAt: Date | string;
	summary?: string;
}

function outletsOf(story: Story): Set<string> {
	return new Set(
		[story.sourceUrl, ...(story.extraSources ?? []).map(({ url }) => url)].map(
			storyOutlet
		)
	);
}

/** Repeats that never became a stored link of their own. */
async function unstored(
	deps: PipelineDeps,
	repeats: readonly FeedStory[]
): Promise<FeedStory[]> {
	const keyOf = ({ item }: FeedStory) => canonicalizeUrl(item.url) ?? item.url;
	const rows: { url?: string }[] = await deps.models.RawSource.find({
		url: { $in: repeats.map(keyOf) },
	})
		.select({ url: 1 })
		.lean();
	const stored = new Set(rows.map(({ url }) => url));
	return repeats.filter((repeat) => !stored.has(keyOf(repeat)));
}

/** Answers how many sources were added. */
export async function joinRepeats(
	deps: PipelineDeps,
	repeats: readonly FeedStory[]
): Promise<number> {
	const open = await unstored(deps, repeats);
	if (open.length === 0) {
		return 0;
	}
	const stories = (
		(await deps.models.News.find({
			status: "published",
			postedAt: { $gte: new Date(deps.now().getTime() - STORY_AGE_MS) },
		})
			.select({
				extraSources: 1,
				postedAt: 1,
				sourceUrl: 1,
				summary: 1,
				title: 1,
			})
			.lean()) as Story[]
	).map((story) => ({
		like: {
			id: String(story._id),
			outlet: storyOutlet(story.sourceUrl),
			postedAt: story.postedAt,
			summary: story.summary,
			title: story.title,
		},
		outlets: outletsOf(story),
		words: titleWords(story.title),
	}));
	const matcher = new StoryMatcher(stories.map(({ like }) => like));
	let joined = 0;
	for (const { feed, item } of open) {
		const { publishedAt: postedAt, summary, title, url } = item;
		const outlet = storyOutlet(url);
		if (!(postedAt && outlet)) {
			continue;
		}
		const draft = { id: `new:${url}`, outlet, postedAt, summary, title };
		const words = titleWords(title);
		const [best] = stories
			.filter(
				(story) =>
					Math.abs(
						new Date(story.like.postedAt).getTime() - postedAt.getTime()
					) <= WINDOW_MS && sameStory(words, story.words)
			)
			.map((story) => ({ score: matcher.score(draft, story.like), story }))
			.filter(({ score }) => score >= REPEAT_THRESHOLD)
			.toSorted((a, b) => b.score - a.score);
		// One link per outlet, and never the story's own outlet again.
		if (!best || best.story.outlets.has(outlet)) {
			continue;
		}
		await addExtraSource(deps, best.story.like.id, {
			name: feed.name,
			postedAt,
			url,
		});
		best.story.outlets.add(outlet);
		joined++;
	}
	return joined;
}
