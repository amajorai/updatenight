/**
 * Links a news story to the catalog entries it is about, without a model:
 * the story's URL against an entry's repository and homepage, and entry
 * names against the story's title and summary. Names that are also plain
 * words count only through the URL, and at most 5 entries are linked.
 */
import type { PipelineDeps } from "./deps.ts";
import {
	buildRelatedIndex,
	type RelatedEntry,
	type RelatedStory,
	relatedMatchesOf,
} from "./news-related-index.ts";

export {
	buildRelatedIndex,
	githubRepoKey,
	MAX_RELATED,
	type RelatedEntry,
	type RelatedIndex,
	type RelatedMatch,
	type RelatedStory,
	type RelatedVia,
	relatedEntriesOf,
	relatedMatchesOf,
} from "./news-related-index.ts";
export {
	COMMON_IN_STORIES,
	isDistinctiveName,
	lowerCaseWordCounts,
} from "./news-related-names.ts";

export interface NewsRelatedOptions {
	dryRun?: boolean;
	limit?: number;
}

export interface NewsRelatedResult {
	changed: number;
	items: number;
	linked: number;
	links: number;
	seconds: number;
	[key: string]: number;
}

function sameIds(a: readonly unknown[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((id, i) => String(id) === b[i]);
}

type StoryRow = RelatedStory & { _id: unknown; relatedEntries?: unknown[] };

/**
 * Bulk stage: links published news items to the published entries they
 * are about, newest first. Each run recomputes the links from the current
 * catalog, so new entries reach older stories too; `--dry-run` logs the
 * links without writing them. All published stories are read even with
 * `--limit`, because the plain word check counts words across all of them.
 */
export async function runNewsRelated(
	deps: PipelineDeps,
	options: NewsRelatedOptions = {}
): Promise<NewsRelatedResult> {
	await deps.connect();
	const { Entry, News } = deps.models;
	const started = Date.now();
	const entries: RelatedEntry[] = await Entry.find({
		status: "published",
		kind: { $ne: "component" },
	})
		.select({ name: 1, slug: 1, kind: 1, homepageUrl: 1, repoUrl: 1 })
		.lean();
	const stories: StoryRow[] = await News.find({ status: "published" })
		.select({ title: 1, summary: 1, sourceUrl: 1, relatedEntries: 1 })
		.sort({ postedAt: -1, _id: -1 })
		.lean();
	const index = buildRelatedIndex(
		entries,
		stories.map((story) => `${story.title}\n${story.summary ?? ""}`)
	);
	const names = new Map(
		entries.map((entry) => [String(entry._id), entry.name])
	);
	const rows = options.limit ? stories.slice(0, options.limit) : stories;
	const stats: NewsRelatedResult = {
		items: rows.length,
		linked: 0,
		links: 0,
		changed: 0,
		seconds: 0,
	};
	for (const row of rows) {
		const matches = relatedMatchesOf(index, row);
		const related = matches.map((match) => match.id);
		if (matches.length > 0) {
			stats.linked++;
			stats.links += matches.length;
			for (const match of matches) {
				stats[`via:${match.via}`] = (stats[`via:${match.via}`] ?? 0) + 1;
			}
			deps.log(
				`news-related: ${String(row._id)} "${row.title.slice(0, 80)}" -> ${matches
					.map((match) => `${names.get(match.id) ?? match.id} (${match.via})`)
					.join(", ")}`
			);
		}
		if (sameIds(row.relatedEntries ?? [], related)) {
			continue;
		}
		stats.changed++;
		if (!options.dryRun) {
			await News.updateOne(
				{ _id: row._id },
				{ $set: { relatedEntries: related } }
			);
		}
	}
	stats.seconds = (Date.now() - started) / 1000;
	return stats;
}
