/**
 * `bun run bulk double-entries --merge <keep>=<repeat>+<repeat>,...`: merges
 * the double entries that a person named (issue #687) and nothing else. The
 * repeats are archived and their address leads to the entry that stays. It
 * takes over their views and news, and what it does not have itself: the
 * repository, the docs link and the texts. Without --write it only reports.
 * A component library goes with its components, see double-libraries.ts.
 */
import { applyEntryMerge, loadEntries } from "@updatenight/db/dedupe-cleanup";
import {
	type KeepFill,
	type NamedMerge,
	planNamedMerges,
} from "@updatenight/db/dedupe-named";
import {
	type EntryMerge,
	type PlanEntry,
	planEntryCleanup,
} from "@updatenight/db/dedupe-plan";
import { Deal } from "@updatenight/db/models/deal.model";
import { Entry } from "@updatenight/db/models/entry.model";
import { News } from "@updatenight/db/models/news.model";
import { Save } from "@updatenight/db/models/save.model";
import { SharedStack } from "@updatenight/db/models/shared-stack.model";
import {
	type LibraryStore,
	libraryStore,
	oldValues,
	planNamedLibraries,
	runLibraryMerge,
} from "./double-libraries.ts";

export interface DoubleEntriesOptions {
	merges: NamedMerge[];
	write?: boolean;
}

export interface DoubleEntriesResult {
	archived: number;
	merged: number;
	/** Named, but not merged: the report says why. */
	refused: number;
}

/** What points to a repeat. */
export interface EntryUses {
	/** Saves, shared stacks and deals. They are not moved by a merge. */
	held: number;
	news: string[];
}

export interface DoubleEntryStore {
	entries: () => Promise<PlanEntry[]>;
	/** Writes the fields and the keys that the repeats gave up. */
	fill: (keep: PlanEntry, fill: KeepFill) => Promise<void>;
	/** Without it a library with components of its own is left alone. */
	libraries?: LibraryStore;
	merge: (merge: EntryMerge) => Promise<number>;
	usesOf: (id: string) => Promise<EntryUses>;
}

export const doubleEntryStore: DoubleEntryStore = {
	entries: loadEntries,
	fill: async (keep, fill) => {
		// The name goes along unchanged, so the hook of the model works out the
		// keys again now that the repeats hold none.
		await Entry.updateOne(
			{ _id: keep._id },
			{ $set: { ...fill, name: keep.name } }
		);
	},
	libraries: libraryStore,
	merge: applyEntryMerge,
	usesOf: async (id) => {
		const held = await Promise.all([
			Save.countDocuments({ entryId: id }),
			SharedStack.countDocuments({ "items.entryId": id }),
			Deal.countDocuments({ entryId: id }),
		]);
		const news = await News.find({ relatedEntries: id })
			.select("_id")
			.lean<{ _id: unknown }[]>();
		return {
			held: held.reduce((sum, count) => sum + count, 0),
			news: news.map(({ _id }) => String(_id)),
		};
	},
};

export async function runDoubleEntries(
	store: DoubleEntryStore,
	options: DoubleEntriesOptions,
	log: (line: string) => void
): Promise<DoubleEntriesResult> {
	const label = options.write ? "double-entries" : "double-entries (dry run)";
	const entries = await store.entries();
	const plan = planEntryCleanup(entries);
	const libraries = store.libraries
		? planNamedLibraries(entries, plan, options.merges)
		: { ready: [], refused: [], rest: options.merges };
	const { ready, refused } = planNamedMerges(plan, libraries.rest);
	const result: DoubleEntriesResult = { archived: 0, merged: 0, refused: 0 };
	for (const { asked, reason } of [...libraries.refused, ...refused]) {
		result.refused++;
		log(`${label}: ${asked.keep} left alone: ${reason}`);
	}
	if (store.libraries) {
		const context = { label, log, write: options.write === true };
		for (const merge of libraries.ready) {
			const done = await runLibraryMerge(
				store.libraries,
				merge,
				store.fill,
				context
			);
			result.archived += done.archived;
			result.merged += done.merged;
			result.refused += done.refused;
		}
	}
	for (const { archive, fill, keep } of ready) {
		const name = `${keep.kind}/${keep.slug}`;
		const all = [keep, ...archive];
		const uses = await Promise.all(all.map(({ _id }) => store.usesOf(_id)));
		log(
			`${label}: ${name} <- ${archive.map((entry) => entry.slug).join(", ")}, takes over ${JSON.stringify(fill)}`
		);
		for (const [index, entry] of all.entries()) {
			log(`  was ${entry.slug} ${oldValues(entry, uses[index]?.news ?? [])}`);
		}
		const held = uses.slice(1).reduce((sum, use) => sum + use.held, 0);
		if (held > 0) {
			result.refused++;
			log(
				`${label}: ${name} left alone: ${held} saves, stacks or deals point to a repeat`
			);
			continue;
		}
		if (!options.write) {
			continue;
		}
		result.archived += await store.merge({ archive, keep });
		await store.fill(keep, fill);
		result.merged++;
	}
	log(
		`${label}: ${options.merges.length} named, ${result.merged} merged, ${result.archived} archived, ${result.refused} left alone`
	);
	return result;
}
