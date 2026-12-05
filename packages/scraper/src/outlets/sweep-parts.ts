/**
 * The parts the outlet sweep and the maker sweep share: the rows without a
 * publisher, their groups by publisher key, the name most rows give a
 * publisher, the order publishers are linked in, the loop that links each
 * group, and the write that links a group of rows.
 */
import type { Model } from "../bulk/deps.ts";
import { chunk, runPool } from "../bulk/run-pool.ts";
import { errorMessage } from "../error-text.ts";
import { type OutletRef, outletMatchKeys } from "./outlet-key.ts";
import type { LinkedPublisher } from "./publisher-book.ts";

/** The flags of a sweep (outlets of stories, makers of tools). */
export interface SweepOptions {
	/** Count what would happen; write nothing. */
	dryRun?: boolean;
	/** At most this many rows, oldest first. */
	limit?: number;
}

/** The rows of one publisher key, and the names they give it. */
export interface SweepGroup {
	ids: unknown[];
	names: Map<string, number>;
	ref: OutletRef;
}

/** What the link loop did to the groups it was given. */
export interface SweepCounts {
	/** Publishers that got a new profile. */
	created: number;
	errors: number;
	/** Rows that now carry a publisher. */
	linked: number;
	/** Publishers that were a publisher before this run. */
	matched: number;
	/** Groups left without a publisher, by the sweep's own rule. */
	skipped: number;
}

const WRITE_BATCH = 500;
const LINKS_AT_ONCE = 4;

/**
 * The option of a sweep's bookkeeping writes (a link, a news mark taken
 * off): they change no content, so the row's `updatedAt` (the "Updated"
 * line of a page, the sitemap's lastmod) stays as it was.
 */
export const KEEP_UPDATED_AT = { timestamps: false } as const;

/** The rows without a publisher that `filter` picks, oldest first, with `fields`. */
export async function readUnlinked<Row>(
	model: Model,
	filter: Record<string, unknown>,
	fields: Record<string, 1>,
	limit?: number
): Promise<Row[]> {
	const query = model.find(filter).select(fields).sort({ _id: 1 });
	if (limit) {
		query.limit(limit);
	}
	return await query.lean();
}

/**
 * Files one row under the group of its publisher key, made when it is the
 * first, and counts the name the row gives the publisher.
 */
export function addToGroup<Group extends SweepGroup>(
	groups: Map<string, Group>,
	ref: OutletRef,
	id: unknown,
	fresh: () => Group,
	name?: string,
	weight = 1
): Group {
	const group = groups.get(ref.key) ?? fresh();
	groups.set(ref.key, group);
	group.ids.push(id);
	if (name) {
		group.names.set(name, (group.names.get(name) ?? 0) + weight);
	}
	return group;
}

/** An empty group of a publisher key. */
export function emptyGroup(ref: OutletRef): SweepGroup {
	return { ids: [], names: new Map<string, number>(), ref };
}

/** The name with the most votes; the first one on a tie, "" when none. */
export function commonName(names: ReadonlyMap<string, number>): string {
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

/**
 * Groups in rounds, sites above others first: "cloudflare.com" is found or
 * made before "blog.cloudflare.com" is looked for, so the blog joins it
 * instead of getting a profile of its own. Within a round no two groups
 * can be one new publisher, so a round runs in parallel.
 */
export function inRounds<T extends { ref: OutletRef }>(
	groups: Iterable<T>
): T[][] {
	const byDepth = new Map<number, T[]>();
	for (const group of groups) {
		const depth = outletMatchKeys(group.ref).length;
		byDepth.set(depth, [...(byDepth.get(depth) ?? []), group]);
	}
	return [...byDepth.entries()]
		.sort(([a], [b]) => a - b)
		.map(([, round]) => round);
}

/**
 * Sets the publisher of the rows that still have none, in batches; a row
 * linked by someone else in the meantime keeps its publisher. No row's
 * `updatedAt` moves (KEEP_UPDATED_AT).
 */
export async function writeBrandId(
	model: Model,
	ids: readonly unknown[],
	brandId: string
): Promise<void> {
	for (const batch of chunk(ids, WRITE_BATCH)) {
		await model.updateMany(
			{ _id: { $in: batch }, brandId: { $exists: false } },
			{ $set: { brandId } },
			KEEP_UPDATED_AT
		);
	}
}

export interface LinkGroupsDeps<Group extends SweepGroup> {
	/** "outlets" or "makers", for the error lines. */
	label: string;
	log: (line: string) => void;
	/** The rows' collection, written unless this is a dry run. */
	model: Model;
	/** The publisher of a group; null leaves it unlinked and counts it skipped. */
	publisherFor: (group: Group) => Promise<LinkedPublisher | null>;
}

/**
 * Finds or makes the publisher of every group and links its rows, one
 * round after the other (inRounds), the groups of a round in parallel. One
 * failing group is counted and logged; the others go on.
 */
export async function linkGroups<Group extends SweepGroup>(
	rounds: readonly (readonly Group[])[],
	deps: LinkGroupsDeps<Group>,
	options: Pick<SweepOptions, "dryRun"> = {}
): Promise<SweepCounts> {
	const made = new Set<string>();
	const matched = new Set<string>();
	const counts = { errors: 0, linked: 0, skipped: 0 };
	const link = async (group: Group) => {
		try {
			const publisher = await deps.publisherFor(group);
			if (!publisher) {
				counts.skipped++;
				return;
			}
			(publisher.created ? made : matched).add(publisher.slug);
			if (publisher.brandId && !options.dryRun) {
				await writeBrandId(deps.model, group.ids, publisher.brandId);
			}
			counts.linked += group.ids.length;
		} catch (error) {
			counts.errors++;
			deps.log(
				`${deps.label}: ${group.ref.key} failed: ${errorMessage(error)}`
			);
		}
	};
	for (const round of rounds) {
		await runPool(round, LINKS_AT_ONCE, link, () => false);
	}
	// A site that joined a publisher made in this run is not an existing
	// publisher: it counts once, as made.
	return {
		...counts,
		created: made.size,
		matched: [...matched].filter((slug) => !made.has(slug)).length,
	};
}
