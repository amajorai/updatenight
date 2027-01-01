import { canonicalizeUrl } from "@updatenight/types/canonical-url";
import {
	entryDedupeKeys,
	entryOwnRepo,
	groupByKeys,
} from "@updatenight/types/entry-dedupe";
import {
	assessEntryText,
	type EntrySafetyReason,
} from "@updatenight/types/entry-safety";
import { StoryMatcher, storyOutlet } from "@updatenight/types/story-match";

/**
 * What the duplicate and junk cleanup would change, worked out without the
 * database so the dry run and the real run decide the same way and tests can
 * check it. Nothing is ever deleted: repeats and junk are archived, a repeat
 * points to the entry or story it was merged into.
 */

export interface PlanEntry {
	_id: string;
	/** Published components of a library (component libraries only). */
	componentCount?: number;
	createdAt?: Date | string;
	dedupeKeys?: string[];
	description?: string | null;
	docsUrl?: string | null;
	duplicateOf?: string;
	homepageUrl?: string | null;
	kind: string;
	name: string;
	repoUrl?: string | null;
	slug: string;
	source?: { kind?: string | null; ref?: string | null } | null;
	status: string;
	tagline?: string | null;
	viewCount?: number;
}

export interface EntryMerge {
	archive: PlanEntry[];
	keep: PlanEntry;
}

export interface FlaggedEntry {
	entry: PlanEntry;
	reasons: EntrySafetyReason[];
}

export interface EntryPlan {
	/**
	 * Repeats left alone for a person to merge: libraries with components of
	 * their own, and groups that name two different repos.
	 */
	held: EntryMerge[];
	/** Public entries that are clearly junk: archived. */
	junk: FlaggedEntry[];
	/** Keys to store per entry id, each key on one entry only. */
	keys: Map<string, string[]>;
	merges: EntryMerge[];
	/** Public entries that fail a softer check: left alone, counted. */
	review: FlaggedEntry[];
}

/** Reasons that make a public entry clearly junk. */
export const JUNK_REASONS: ReadonlySet<EntrySafetyReason> = new Set([
	"placeholder-name",
	"prompt-injection",
	"spam",
	"gibberish",
]);

const STATUS_RANK: Record<string, number> = {
	published: 0,
	draft: 1,
	archived: 2,
};

function isHumanDecided(entry: PlanEntry): boolean {
	return (
		entry.source?.kind === "manual" ||
		(entry.source?.ref ?? "").startsWith("tool-request:")
	);
}

function timeOf(value: Date | string | undefined): number {
	if (!value) {
		return Number.POSITIVE_INFINITY;
	}
	const time = new Date(value).getTime();
	return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

/**
 * The entry a group keeps: published first, then the library with more
 * components, then one a person added, then the most viewed, then the
 * oldest.
 */
export function compareKeep(a: PlanEntry, b: PlanEntry): number {
	return (
		(STATUS_RANK[a.status] ?? 3) - (STATUS_RANK[b.status] ?? 3) ||
		(b.componentCount ?? 0) - (a.componentCount ?? 0) ||
		Number(isHumanDecided(b)) - Number(isHumanDecided(a)) ||
		(b.viewCount ?? 0) - (a.viewCount ?? 0) ||
		timeOf(a.createdAt) - timeOf(b.createdAt) ||
		a._id.localeCompare(b._id)
	);
}

function mergeGroups(
	live: readonly PlanEntry[],
	keysOf: ReadonlyMap<string, string[] | undefined>
): { held: EntryMerge[]; merges: EntryMerge[] } {
	const merges: EntryMerge[] = [];
	const held: EntryMerge[] = [];
	for (const group of groupByKeys(live, (entry) => keysOf.get(entry._id))) {
		const [keep, ...rest] = [...group].sort(compareKeep);
		if (!keep) {
			continue;
		}
		// A repeat library with components of its own needs a person: its
		// component pages have nowhere to send people. So do two repos.
		const hasComponents = rest.some((entry) => (entry.componentCount ?? 0) > 0);
		const repos = new Set(
			group.map((entry) => entryOwnRepo(entry)).filter(Boolean)
		);
		(hasComponents || repos.size > 1 ? held : merges).push({
			keep,
			archive: rest,
		});
	}
	return { merges, held };
}

function flagEntries(entries: readonly PlanEntry[]): {
	junk: FlaggedEntry[];
	review: FlaggedEntry[];
} {
	const junk: FlaggedEntry[] = [];
	const review: FlaggedEntry[] = [];
	for (const entry of entries) {
		if (entry.status !== "published") {
			continue;
		}
		const { ok, reasons } = assessEntryText(entry, {
			component: entry.kind === "component",
			requireDescription: false,
		});
		if (ok) {
			continue;
		}
		const clear = reasons.some((reason) => JUNK_REASONS.has(reason));
		(clear ? junk : review).push({ entry, reasons });
	}
	return { junk, review };
}

/**
 * Every key on one entry: kept entries first, so a repeat never holds a key
 * its kept entry needs. Entries that already store their keys are left out.
 */
function assignKeys(
	entries: readonly PlanEntry[],
	keysOf: ReadonlyMap<string, string[] | undefined>
): Map<string, string[]> {
	const keys = new Map<string, string[]>();
	const taken = new Set<string>();
	for (const entry of [...entries].sort(compareKeep)) {
		const own = (keysOf.get(entry._id) ?? []).filter((key) => !taken.has(key));
		for (const key of own) {
			taken.add(key);
		}
		const stored = entry.dedupeKeys ?? [];
		const same =
			own.length === stored.length && own.every((key, i) => key === stored[i]);
		if (own.length > 0 && !same) {
			keys.set(entry._id, own);
		}
	}
	return keys;
}

export function planEntryCleanup(entries: readonly PlanEntry[]): EntryPlan {
	const live = entries.filter((entry) => !entry.duplicateOf);
	const keysOf = new Map(
		live.map((entry) => [entry._id, entryDedupeKeys(entry)] as const)
	);
	const { merges, held } = mergeGroups(live, keysOf);
	const merged = new Set(
		merges.flatMap((merge) => merge.archive.map((entry) => entry._id))
	);
	const rest = live.filter((entry) => !merged.has(entry._id));
	const { junk, review } = flagEntries(rest);
	return { merges, held, junk, review, keys: assignKeys(rest, keysOf) };
}

export interface PlanStory {
	_id: string;
	duplicateOf?: string;
	postedAt: Date | string;
	source?: { kind?: string | null } | null;
	sourceName?: string | null;
	sourceUrl: string;
	status: string;
	summary?: string | null;
	title: string;
	viewCount?: number;
}

export interface StoryMerge {
	archive: PlanStory[];
	keep: PlanStory;
}

function compareStoryKeep(a: PlanStory, b: PlanStory): number {
	const curated = (story: PlanStory) => Number(story.source?.kind === "manual");
	return (
		curated(b) - curated(a) ||
		timeOf(a.postedAt) - timeOf(b.postedAt) ||
		(b.viewCount ?? 0) - (a.viewCount ?? 0) ||
		a._id.localeCompare(b._id)
	);
}

/**
 * Published stories that repeat each other: the same source page, or the
 * same story from two outlets close in time (StoryMatcher). Each repeat
 * joins the cluster of the first story it matches, oldest first, so a chain
 * of loose matches never pulls two clusters together.
 */
export function planNewsCleanup(stories: readonly PlanStory[]): StoryMerge[] {
	const live = stories
		.filter((story) => story.status === "published" && !story.duplicateOf)
		.sort((a, b) => timeOf(a.postedAt) - timeOf(b.postedAt));
	const clusterOf = new Map<string, string>();
	const byUrl = new Map<string, string>();
	const matcher = new StoryMatcher();
	for (const story of live) {
		const url = canonicalizeUrl(story.sourceUrl) ?? story.sourceUrl;
		const like = {
			id: story._id,
			title: story.title,
			summary: story.summary,
			outlet: storyOutlet(story.sourceUrl),
			postedAt: story.postedAt,
		};
		const sameUrl = byUrl.get(url);
		const match = sameUrl ? null : matcher.findSame(like);
		const joined = sameUrl ?? match?.id;
		clusterOf.set(
			story._id,
			joined ? (clusterOf.get(joined) ?? joined) : story._id
		);
		if (!sameUrl) {
			byUrl.set(url, story._id);
			matcher.add(like);
		}
	}
	const clusters = new Map<string, PlanStory[]>();
	for (const story of live) {
		const root = clusterOf.get(story._id) ?? story._id;
		clusters.set(root, [...(clusters.get(root) ?? []), story]);
	}
	const merges: StoryMerge[] = [];
	for (const cluster of clusters.values()) {
		if (cluster.length < 2) {
			continue;
		}
		const [keep, ...archive] = [...cluster].sort(compareStoryKeep);
		if (keep) {
			merges.push({ keep, archive });
		}
	}
	return merges;
}
