/** Stories a publisher page shows at a time: rows of two and three. */
export const STORIES_PAGE_SIZE = 24;

/** How many pages the stories of a publisher fill. */
export function storyPages(stories: number): number {
	return Math.ceil(Math.max(0, stories) / STORIES_PAGE_SIZE);
}

/** The profile page of a publisher (tool maker or news outlet). */
export function publisherHref(slug: string): string {
	return `/publishers/${encodeURIComponent(slug)}`;
}

/** Address of one page of a publisher's stories; page 1 is the plain page. */
export function storiesHref(slug: string, page: number): string {
	const base = publisherHref(slug);
	return page > 1 ? `${base}?page=${page}` : base;
}

function counted(count: number, one: string, many: string): string {
	return `${count.toLocaleString("en-SG")} ${count === 1 ? one : many}`;
}

/**
 * The counts in the line under a publisher's name: its entries, then its
 * stories when it has any. An outlet with stories and no entries shows only
 * its stories.
 */
export function publisherCountLabels(
	entries: number,
	stories: number
): string[] {
	const labels: string[] = [];
	if (entries > 0 || stories === 0) {
		labels.push(counted(entries, "entry", "entries"));
	}
	if (stories > 0) {
		labels.push(counted(stories, "story", "stories"));
	}
	return labels;
}

/** The story count on a news outlet's card in the publishers list. */
export function storyCountLabel(stories: number): string {
	return counted(stories, "story", "stories");
}
