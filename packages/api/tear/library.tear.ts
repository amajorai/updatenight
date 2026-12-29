import "./stand-in.ts";
import { assert, choice, test } from "@anomaly/tear/mbt";
import { QUOTAS } from "@updatenight/config";
import { type MemoryDb, memoryHost } from "./memory-db.ts";

/**
 * The private library: saves of catalog entries and the folders they go in,
 * for two people on the free plan and a server without transactions.
 */
const {
	createPersonalCollection,
	createPersonalSave,
	deletePersonalCollection,
	deletePersonalSave,
	LibraryLimitError,
	updatePersonalSave,
} = await import("../src/lib/personal-library.ts");

const ADA = "a0000000000000000000000a";
const BEN = "b0000000000000000000000b";
const ENTRIES = ["e00000000000000000000001", "e00000000000000000000002"];

type Act =
	| { entryId: string; folderIds: string[]; op: "save"; userId: string }
	| { folderId: string; op: "drop-folder"; userId: string }
	| { folderIds: string[]; op: "move"; saveId: string; userId: string }
	| { op: "folder"; userId: string }
	| { op: "unsave"; saveId: string; userId: string };

interface Snap {
	folders: { id: string; userId: string }[];
	saves: { entryId: string; folderIds: string[]; id: string; userId: string }[];
}

// The service asks once per process whether the server has transactions and
// builds its index once. Both happen here, so every trial starts the same.
await createPersonalSave(ADA, { entryId: ENTRIES[0] as string });
await createPersonalCollection(ADA, "First");

function run(action: Act): Promise<unknown> {
	switch (action.op) {
		case "save":
			return createPersonalSave(action.userId, {
				collectionIds: action.folderIds,
				entryId: action.entryId,
			});
		case "move":
			return updatePersonalSave(action.userId, action.saveId, {
				collectionIds: action.folderIds,
			});
		case "unsave":
			return deletePersonalSave(action.userId, { saveId: action.saveId });
		case "folder":
			return createPersonalCollection(action.userId, "Folder");
		default:
			return deletePersonalCollection(action.userId, action.folderId);
	}
}

const library = memoryHost<Act, Snap>({
	act: async (action) => {
		try {
			return (await run(action)) ? "done" : "nothing";
		} catch (error) {
			if (error instanceof LibraryLimitError) {
				return error.message;
			}
			const { keyPattern } = error as { keyPattern?: object };
			return `error: ${String(error)} ${JSON.stringify(keyPattern ?? {})}`;
		}
	},
	observe: (db: MemoryDb) => ({
		folders: db.rows("Collection").map((row) => ({
			id: String(row._id),
			userId: String(row.userId),
		})),
		saves: db.rows("Save").map((row) => ({
			entryId: String(row.entryId),
			folderIds: (row.collectionIds as unknown[]).map(String),
			id: String(row._id),
			userId: String(row.userId),
		})),
	}),
	seed: (db, bug) => {
		db.ignoreUnique = bug === "no-unique-index";
	},
});

export default test<Act, undefined, { library: typeof library }>({
	act: (w, action) => {
		w.hosts.library.send(action);
	},
	bug: "no-unique-index",
	check: (w) => {
		const { folders, saves } = w.snapshots.library;
		const keys = saves.map((save) => `${save.userId}:${save.entryId}`);
		assert(new Set(keys).size === keys.length, "one save per person and entry");
		for (const userId of [ADA, BEN]) {
			const mine = folders.filter((folder) => folder.userId === userId);
			assert(
				mine.length <= QUOTAS.freeFolderMax,
				"no more folders than the free plan has"
			);
			const own = new Set(mine.map((folder) => folder.id));
			assert(
				saves
					.filter((save) => save.userId === userId)
					.every((save) => save.folderIds.every((id) => own.has(id))),
				"a save names only folders that are there"
			);
		}
	},
	choices: (w) => {
		const { folders, saves } = w.snapshots.library;
		return [ADA, BEN].flatMap((userId) => {
			const mine = folders.filter((folder) => folder.userId === userId);
			const places = [[], ...mine.map((folder) => [folder.id])];
			return [
				choice<Act>({ op: "folder", userId }, 2),
				...mine.map(({ id }) =>
					choice<Act>({ folderId: id, op: "drop-folder", userId })
				),
				...ENTRIES.flatMap((entryId) =>
					places.map((folderIds) =>
						choice<Act>({ entryId, folderIds, op: "save", userId })
					)
				),
				...saves
					.filter((save) => save.userId === userId)
					.flatMap(({ id }) => [
						choice<Act>({ op: "unsave", saveId: id, userId }),
						...places.map((folderIds) =>
							choice<Act>({ folderIds, op: "move", saveId: id, userId })
						),
					]),
			];
		});
	},
	concurrency: 2,
	hosts: { library },
	id: "library",
	maxSteps: 8,
	reply: (_w, sent, reply) => {
		assert(
			!String(reply).startsWith("error"),
			`${sent.action.op} answers without an error`,
			String(reply)
		);
	},
});
