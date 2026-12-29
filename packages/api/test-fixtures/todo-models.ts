import { type Doc, matchesFilter } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "./memory-model.ts";

// The collections behind the todo lists, in memory, with the defaults their
// mongoose schemas fill in.

function withDeleteMany(rows: Doc[], defaults: Doc) {
	return {
		...memoryModel(rows, defaults),
		deleteMany: (filter: unknown) => {
			const kept = rows.filter((row) => !matchesFilter(row, filter));
			const deletedCount = rows.length - kept.length;
			rows.splice(0, rows.length, ...kept);
			return Promise.resolve({ deletedCount });
		},
	};
}

export function todoModels() {
	const items: Doc[] = [];
	const switches: Doc[] = [];
	return {
		TodoGithub: memoryModel(switches, { enabled: false, unlinked: false }),
		TodoItem: withDeleteMany(items, {
			createdAt: new Date("2026-03-01T08:00:00.000Z"),
			doneAt: null,
			hiddenAt: null,
			projectId: null,
			removedAt: null,
			repoHidden: false,
		}),
		items,
		reset() {
			items.splice(0);
			switches.splice(0);
		},
		switches,
	};
}

/** An item the import made, as it is stored. */
export function importedTodo(fields: Doc = {}): Doc {
	return {
		_id: "66db0000000000000000aa01",
		createdAt: new Date("2026-03-02T09:00:00.000Z"),
		doneAt: new Date("2026-03-02T08:00:00.000Z"),
		hiddenAt: null,
		projectId: null,
		removedAt: null,
		repoHidden: false,
		source: "github",
		sourceKey: "PR_1",
		sourceKind: "pull-request",
		sourceRepo: "example/engine",
		sourceRepoId: "R_1",
		sourceUrl: "https://github.com/example/engine/pull/7",
		text: "Make the engine faster",
		userId: "ada",
		...fields,
	};
}
