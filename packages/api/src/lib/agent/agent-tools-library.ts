import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { CATALOG_ENTRY_KINDS } from "@updatenight/types";
import { z } from "zod";
import { connectedDb } from "../connected-db.ts";
import {
	createPersonalSave,
	deletePersonalSave,
	LibraryLimitError,
} from "../personal-library.ts";
import { objectIdSchema } from "./agent-contract.ts";
import { AgentToolRefusal, writeTool } from "./agent-tools.ts";

/**
 * The saved-tools tools of the agent: save a catalog entry to the member's
 * personal library, or take one out. Every query carries the member's user
 * id and the personal scope (no organization), so a team library or another
 * member's saves are never read or changed.
 */

const entryRef = {
	kind: z.enum(CATALOG_ENTRY_KINDS).describe("The kind of the catalog entry."),
	slug: z
		.string()
		.min(1)
		.max(200)
		.describe("The slug of the catalog entry, as searchCatalog returns it."),
};

interface EntryRow {
	_id: unknown;
	name: string;
}

async function catalogEntry(
	kind: string,
	slug: string,
	published: boolean
): Promise<{ entryId: string; name: string }> {
	const { Entry } = await connectedDb();
	const entry = await Entry.findOne(
		{ kind, slug, ...(published ? { status: "published" } : {}) },
		{ _id: 1, name: 1 }
	).lean<EntryRow | null>();
	if (!entry) {
		throw new AgentToolRefusal(
			"I could not find that in the catalog. Search for it first."
		);
	}
	return { entryId: String(entry._id), name: entry.name };
}

function personalSave(userId: string, entryId: string) {
	return { userId, entryId, organizationId: null };
}

const savedEntrySchema = z.strictObject({
	entryId: objectIdSchema,
	name: z.string().max(200),
});

export const saveToolTool = writeTool({
	name: "saveTool",
	kind: "create",
	description:
		"Save a catalog entry (a tool, skill, MCP server or component) to the signed-in member's saved tools.",
	inputSchema: z.strictObject(entryRef),
	argsSchema: savedEntrySchema,
	undoSchema: z.strictObject({ entryId: objectIdSchema }),
	async prepare(userId, input) {
		const entry = await catalogEntry(input.kind, input.slug, true);
		const { Save } = await connectedDb();
		if (await Save.exists(personalSave(userId, entry.entryId))) {
			throw new AgentToolRefusal(
				`${entry.name} is already in your saved tools.`
			);
		}
		return {
			args: { entryId: entry.entryId, name: entry.name },
			changes: [{ label: "Saved tools", after: `Add ${entry.name}` }],
			title: `Save ${entry.name}`,
			undo: true,
		};
	},
	async apply(userId, args) {
		const { Entry, Save } = await connectedDb();
		if (!(await Entry.exists({ _id: args.entryId, status: "published" }))) {
			throw new AgentToolRefusal("That entry is no longer in the catalog.");
		}
		// One insert: the unique personal index refuses a second save of the
		// entry, so undo can never remove a save the member made themselves.
		try {
			await Save.create(personalSave(userId, args.entryId));
		} catch (error) {
			if (isDuplicateKeyError(error)) {
				throw new AgentToolRefusal(
					`${args.name} is already in your saved tools.`
				);
			}
			throw error;
		}
		return {
			entity: { kind: "save", id: args.entryId },
			sentence: `Saved ${args.name}`,
			summary: `Saved ${args.name} to your saved tools.`,
			undo: { entryId: args.entryId },
		};
	},
	async undo(userId, payload) {
		if (!(await deletePersonalSave(userId, { entryId: payload.entryId }))) {
			throw new AgentToolRefusal("It is no longer in your saved tools.");
		}
		return "Removed it from your saved tools.";
	},
});

const removedSaveSchema = z.strictObject({
	entryId: objectIdSchema,
	name: z.string().max(200),
	tags: z.array(z.string().max(100)).max(100),
	note: z.string().max(4096).optional(),
	collectionIds: z.array(objectIdSchema).max(100),
});

interface SaveRow {
	collectionIds?: unknown[];
	note?: string | null;
	tags?: string[];
}

export const unsaveToolTool = writeTool({
	name: "unsaveTool",
	kind: "delete",
	description:
		"Remove a catalog entry from the signed-in member's saved tools. The member always approves it first; it can be undone.",
	inputSchema: z.strictObject(entryRef),
	argsSchema: savedEntrySchema,
	undoSchema: removedSaveSchema,
	async prepare(userId, input) {
		const entry = await catalogEntry(input.kind, input.slug, false);
		const { Save } = await connectedDb();
		if (!(await Save.exists(personalSave(userId, entry.entryId)))) {
			throw new AgentToolRefusal(`${entry.name} is not in your saved tools.`);
		}
		return {
			args: { entryId: entry.entryId, name: entry.name },
			changes: [
				{ label: "Saved tools", before: entry.name, after: "Removed" },
			],
			title: `Remove ${entry.name} from saved tools`,
			undo: true,
		};
	},
	async apply(userId, args) {
		const removed = (await deletePersonalSave(userId, {
			entryId: args.entryId,
		})) as SaveRow | null;
		if (!removed) {
			throw new AgentToolRefusal(
				`${args.name} is no longer in your saved tools.`
			);
		}
		return {
			entity: { kind: "save", id: args.entryId },
			sentence: `Removed ${args.name} from saved tools`,
			summary: `Removed ${args.name} from your saved tools.`,
			undo: {
				entryId: args.entryId,
				name: args.name,
				tags: [...(removed.tags ?? [])],
				...(removed.note ? { note: removed.note } : {}),
				collectionIds: (removed.collectionIds ?? []).map(String),
			},
		};
	},
	async undo(userId, payload) {
		const { Collection, Save } = await connectedDb();
		if (await Save.exists(personalSave(userId, payload.entryId))) {
			throw new AgentToolRefusal(
				`${payload.name} is already back in your saved tools.`
			);
		}
		// Only folders the member still owns; one deleted since is left out.
		const folders: { _id: unknown }[] = await Collection.find(
			{ _id: { $in: payload.collectionIds }, userId },
			{ _id: 1 }
		).lean();
		try {
			await createPersonalSave(userId, {
				entryId: payload.entryId,
				tags: payload.tags,
				note: payload.note,
				collectionIds: folders.map((folder) => String(folder._id)),
			});
		} catch (error) {
			if (error instanceof LibraryLimitError) {
				throw new AgentToolRefusal(
					"One of its folders is gone, so I could not put it back. Try again."
				);
			}
			throw error;
		}
		return `Put ${payload.name} back in your saved tools.`;
	},
});
