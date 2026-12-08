import type { NewsStory } from "@/src/components/news/news-card";

/** How many top stories the news page turns through. */
export const TOP_STORY_COUNT = 5;

/**
 * The top stories: the newest stories that have a picture, newest first, at
 * most `max` of them. The rest of the page keeps its order without them.
 */
export function splitTopStories(
	stories: NewsStory[],
	max = TOP_STORY_COUNT
): { rest: NewsStory[]; top: NewsStory[] } {
	const top = stories.filter((story) => story.image).slice(0, max);
	const picked = new Set(top);
	return { rest: stories.filter((story) => !picked.has(story)), top };
}
