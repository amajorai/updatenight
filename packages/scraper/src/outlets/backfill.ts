/**
 * Links the news stories that have no outlet yet: every story stored before
 * outlets existed, and any story written without one since (the admin form
 * when a lookup failed). Safe to run again: a linked story is left alone.
 */
import { chunk, runPool } from "../bulk/run-pool.ts";
import { errorMessage } from "../error-text.ts";
import { type OutletRef, outletMatchKeys } from "./outlet-key.ts";
import type { OutletLinker } from "./outlet-link.ts";
import { outletName } from "./outlet-name.ts";

// biome-ignore lint/suspicious/noExplicitAny: mongoose models are loaded lazily
type Model = any;

export interface OutletBackfillDeps {
	log: (line: string) => void;
	News: Model;
	outlets: OutletLinker;
}

export interface OutletBackfillOptions {
	/** Count what would happen; write nothing. */
	dryRun?: boolean;
	/** At most this many stories, oldest first. */
	limit?: number;
}

export interface OutletBackfillResult {
	/** Outlets that got a new profile. */
	created: number;
	errors: number;
	/** Stories that now carry an outlet. */
	linked: number;
	/** Outlets that were a publisher before this run. */
	matched: number;
	/** Stories without an outlet when the run began. */
	stories: number;
	/** Stories whose address names no outlet. */
	unlinked: number;
}

interface Story {
	_id: unknown;
	sourceName?: string;
	sourceUrl?: string;
}

interface Group {
	ids: unknown[];
	names: Map<string, number>;
	ref: OutletRef;
}

const LOOKUPS_AT_ONCE = 4;
const WRITE_BATCH = 500;
/** What the platform itself calls an account outweighs any story. */
const PLATFORM_NAME_WEIGHT = 1000;

/** The name most of an outlet's stories give it; the first one on a tie. */
function commonName(names: Map<string, number>): string {
	let winner = "";
	let most = 0;
	for (const [name, count] of names) {
		if (count > most) {
			winner = name;
			most = count;
		}
	}
	return winner;
}

function addStory(
	groups: Map<string, Group>,
	story: Story,
	found: { name?: string; ref: OutletRef }
): void {
	const group = groups.get(found.ref.key) ?? {
		ids: [],
		names: new Map<string, number>(),
		ref: found.ref,
	};
	groups.set(found.ref.key, group);
	group.ids.push(story._id);
	const name = found.name ?? outletName(found.ref, story.sourceName ?? "");
	const weight = found.name ? PLATFORM_NAME_WEIGHT : 1;
	group.names.set(name, (group.names.get(name) ?? 0) + weight);
}

/**
 * The outlets in rounds, sites above others first: "cloudflare.com" is
 * found or made before "blog.cloudflare.com" is looked for, so the blog
 * joins it instead of getting a profile of its own. Within a round no two
 * outlets can be one publisher, so a round runs in parallel.
 */
function rounds(groups: Iterable<Group>): Group[][] {
	const byDepth = new Map<number, Group[]>();
	for (const group of groups) {
		const depth = outletMatchKeys(group.ref).length;
		byDepth.set(depth, [...(byDepth.get(depth) ?? []), group]);
	}
	return [...byDepth.entries()]
		.sort(([a], [b]) => a - b)
		.map(([, round]) => round);
}

async function groupStories(
	stories: readonly Story[],
	outlets: OutletLinker
): Promise<{ groups: Map<string, Group>; unlinked: number }> {
	const groups = new Map<string, Group>();
	let unlinked = 0;
	const found = new Array<{ name?: string; ref: OutletRef | null }>(
		stories.length
	);
	await runPool(
		stories,
		LOOKUPS_AT_ONCE,
		async (story, i) => {
			found[i] = await outlets
				.refFor(story.sourceUrl ?? "")
				.catch(() => ({ ref: null }));
		},
		() => false
	);
	// Grouped in story order, so a tie of names goes to the oldest story.
	for (const [i, story] of stories.entries()) {
		const outlet = found[i];
		if (outlet?.ref) {
			addStory(groups, story, { ...outlet, ref: outlet.ref });
		} else {
			unlinked++;
		}
	}
	return { groups, unlinked };
}

export async function linkNewsOutlets(
	deps: OutletBackfillDeps,
	options: OutletBackfillOptions = {}
): Promise<OutletBackfillResult> {
	const { News, outlets } = deps;
	const query = News.find({ brandId: { $exists: false } })
		.select({ sourceName: 1, sourceUrl: 1 })
		.sort({ _id: 1 });
	if (options.limit) {
		query.limit(options.limit);
	}
	const stories: Story[] = await query.lean();
	const { groups, unlinked } = await groupStories(stories, outlets);
	const result: OutletBackfillResult = {
		stories: stories.length,
		linked: 0,
		unlinked,
		created: 0,
		matched: 0,
		errors: 0,
	};

	const made = new Set<string>();
	const matched = new Set<string>();
	const link = async (group: Group) => {
		try {
			const outlet = await outlets.outletFor(
				group.ref,
				commonName(group.names)
			);
			if (outlet.created) {
				made.add(outlet.slug);
			} else {
				matched.add(outlet.slug);
			}
			if (outlet.brandId && !options.dryRun) {
				for (const ids of chunk(group.ids, WRITE_BATCH)) {
					await News.updateMany(
						{ _id: { $in: ids }, brandId: { $exists: false } },
						{ $set: { brandId: outlet.brandId } }
					);
				}
			}
			result.linked += group.ids.length;
		} catch (error) {
			result.errors++;
			deps.log(`outlets: ${group.ref.key} failed: ${errorMessage(error)}`);
		}
	};
	for (const round of rounds(groups.values())) {
		await runPool(round, LOOKUPS_AT_ONCE, link, () => false);
	}
	// A blog that joined an outlet made in this run is not an existing
	// publisher: it counts once, as made.
	result.created = made.size;
	result.matched = [...matched].filter((slug) => !made.has(slug)).length;
	deps.log(
		`outlets${options.dryRun ? " (dry run)" : ""}: ${result.stories} stories without an outlet, ${result.linked} linked to ${result.created + result.matched} outlets (${result.created} new, ${result.matched} existing publishers), ${result.unlinked} without an outlet in their address, ${result.errors} errors`
	);
	return result;
}

/** The sweep against the real database and network, for the command line and the cron route. */
export async function runOutletBackfill(
	options: OutletBackfillOptions = {}
): Promise<OutletBackfillResult> {
	const { connectMongo, News } = await import("@updatenight/db");
	const { loadOutletLinker } = await import("./outlet-link.ts");
	await connectMongo();
	const log = (line: string) => console.log(line);
	return linkNewsOutlets(
		{ News, log, outlets: await loadOutletLinker(log, options) },
		options
	);
}
