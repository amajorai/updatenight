import {
	type LinkCollections,
	type LinkRows,
	type SocialLinksStore,
	socialLinksStoreOf,
} from "@updatenight/db/social-links";
import {
	applyUpdate,
	type Doc,
	matchesFilter,
	sortRows,
} from "@updatenight/db/testing/memory-mongo";

// The real storage code of linked accounts over arrays. Every call yields
// once and then runs in one step, like a single-document operation, so two
// senders at once interleave between their steps as they would in MongoDB.

let nextId = 0;

function objectId(): string {
	nextId += 1;
	return nextId.toString(16).padStart(24, "0");
}

/** The plain fields of an upsert's filter, which its new row starts with. */
function equalities(filter: Record<string, unknown>): Doc {
	return Object.fromEntries(
		Object.entries(filter).filter(
			([, value]) => typeof value === "string" || typeof value === "number"
		)
	);
}

function memoryRows(rows: Doc[], now: () => Date): LinkRows {
	return {
		async find(filter, sort, limit) {
			await Promise.resolve();
			return sortRows(
				rows.filter((row) => matchesFilter(row, filter)),
				sort
			)
				.slice(0, limit)
				.map((row) => ({ ...row }));
		},
		async findOne(filter) {
			await Promise.resolve();
			const row = rows.find((candidate) => matchesFilter(candidate, filter));
			return row ? { ...row } : null;
		},
		async remove(filter) {
			await Promise.resolve();
			const at = rows.findIndex((row) => matchesFilter(row, filter));
			return at === -1 ? null : (rows.splice(at, 1)[0] ?? null);
		},
		async take(filter, update, options = {}) {
			await Promise.resolve();
			const matching = rows.filter((row) => matchesFilter(row, filter));
			const found = options.sort
				? sortRows(matching, options.sort)[0]
				: matching[0];
			if (found) {
				applyUpdate(found, update);
				return { ...found };
			}
			if (!options.upsert) {
				return null;
			}
			const row: Doc = {
				_id: objectId(),
				createdAt: now(),
				...equalities(filter),
			};
			applyUpdate(row, update, true);
			rows.push(row);
			return { ...row };
		},
		async update(filter, update) {
			await Promise.resolve();
			const matching = rows.filter((row) => matchesFilter(row, filter));
			for (const row of matching) {
				applyUpdate(row, update);
			}
			return matching.length;
		},
	};
}

export interface SocialLinksMemory {
	accounts: Doc[];
	apps: Doc[];
	jobs: Doc[];
	states: Doc[];
	store: SocialLinksStore;
}

export function socialLinksMemory(now: () => Date): SocialLinksMemory {
	const rows = {
		accounts: [] as Doc[],
		apps: [] as Doc[],
		jobs: [] as Doc[],
		states: [] as Doc[],
	};
	const collections: LinkCollections = {
		accounts: memoryRows(rows.accounts, now),
		apps: memoryRows(rows.apps, now),
		jobs: memoryRows(rows.jobs, now),
		states: memoryRows(rows.states, now),
	};
	return { ...rows, store: socialLinksStoreOf(collections) };
}
