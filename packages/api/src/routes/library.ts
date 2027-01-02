import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { withHeldEntryBrands } from "../lib/entry-brands.ts";
import { ENTRY_LIST_FIELDS } from "../lib/entry-list-query.ts";
import {
	createPersonalCollection,
	createPersonalSave,
	deletePersonalCollection,
	deletePersonalSave,
	LibraryLimitError,
	personalEntryParam,
	personalFolderInput,
	personalItemParam,
	personalSaveInput,
	personalSaveUpdate,
	renamePersonalCollection,
	updatePersonalSave,
} from "../lib/personal-library.ts";
import {
	folderIds,
	MAX_SAVE_STATES_QUERY,
	parseEntryIds,
	personalSaveStates,
} from "../lib/save-states.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { libraryItems } from "./library-item-routes.ts";

const saveCheckQuery = personalEntryParam.partial().extend({
	entryIds: z.string().max(MAX_SAVE_STATES_QUERY).optional(),
});

const library = new Hono<AppEnv>();

library.use("*", requireUserMiddleware());
library.route("/items", libraryItems);

library.get("/", async (c) => {
	const user = c.get("user") as { id: string };
	const { Save } = await import("@updatenight/db");
	const saves = (await Save.find({ userId: user.id, organizationId: null })
		.sort({ createdAt: -1 })
		// Only published entries, as in the entry lists: a save of any other one
		// stays, without its entry, and shows it again once it is published.
		.populate({
			path: "entryId",
			match: { status: "published" },
			select: ENTRY_LIST_FIELDS,
		})
		.lean()) as Record<string, unknown>[];
	// Each saved entry with its maker, as the entry lists answer it.
	return c.json(await withHeldEntryBrands(saves));
});

// Collections CRUD
library.get("/collections", async (c) => {
	const user = c.get("user") as { id: string };
	const { Collection } = await import("@updatenight/db");
	const collections = await Collection.find({ userId: user.id })
		.sort({ createdAt: -1 })
		.lean();
	return c.json(collections);
});

library.post(
	"/collections",
	zValidator("json", personalFolderInput),
	async (c) => {
		const user = c.get("user") as { id: string };
		const { name } = c.req.valid("json");
		try {
			return c.json(await createPersonalCollection(user.id, name), 201);
		} catch (error) {
			// The folder limit of free accounts (QUOTAS.freeFolderMax).
			if (error instanceof LibraryLimitError) {
				return c.json({ error: error.message, upgrade: true }, 402);
			}
			throw error;
		}
	}
);

library.patch(
	"/collections/:id",
	zValidator("param", personalItemParam),
	zValidator("json", personalFolderInput),
	async (c) => {
		const user = c.get("user") as { id: string };
		const folder = await renamePersonalCollection(
			user.id,
			c.req.valid("param").id,
			c.req.valid("json").name
		);
		return folder ? c.json(folder) : c.json({ error: "Not found" }, 404);
	}
);

library.delete(
	"/collections/:id",
	zValidator("param", personalItemParam),
	async (c) => {
		const user = c.get("user") as { id: string };
		await deletePersonalCollection(user.id, c.req.valid("param").id);
		return c.json({ ok: true });
	}
);

library.post("/saves", zValidator("json", personalSaveInput), async (c) => {
	const user = c.get("user") as { id: string };
	try {
		return c.json(await createPersonalSave(user.id, c.req.valid("json")), 201);
	} catch (error) {
		// Saves are not limited on any plan, so there is nothing to upgrade
		// for: the one refusal left is a folder that is not the caller's.
		if (error instanceof LibraryLimitError) {
			return c.json({ error: error.message }, 403);
		}
		throw error;
	}
});

library.patch(
	"/saves/:id",
	zValidator("param", personalItemParam),
	zValidator("json", personalSaveUpdate),
	async (c) => {
		const user = c.get("user") as { id: string };
		let save: Awaited<ReturnType<typeof updatePersonalSave>>;
		try {
			save = await updatePersonalSave(
				user.id,
				c.req.valid("param").id,
				c.req.valid("json")
			);
		} catch (error) {
			if (error instanceof LibraryLimitError) {
				return c.json({ error: error.message }, 403);
			}
			throw error;
		}
		if (!save) {
			return c.json({ error: "Not found" }, 404);
		}
		return c.json(save);
	}
);

library.delete(
	"/saves/:id",
	zValidator("param", personalItemParam),
	async (c) => {
		const user = c.get("user") as { id: string };
		await deletePersonalSave(user.id, { saveId: c.req.valid("param").id });
		return c.json({ ok: true });
	}
);

// One entry (`entryId`), or all the cards of a page at once (`entryIds`).
library.get("/saves/check", zValidator("query", saveCheckQuery), async (c) => {
	const user = c.get("user") as { id: string };
	const { entryId, entryIds } = c.req.valid("query");
	if (entryIds !== undefined) {
		return c.json({
			saves: await personalSaveStates(user.id, parseEntryIds(entryIds)),
		});
	}
	const { Save } = await import("@updatenight/db");
	const rawSave = await Save.findOne({
		userId: user.id,
		entryId,
		organizationId: null,
	}).lean();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const save = rawSave as any;
	if (!save) {
		return c.json({ saved: false });
	}
	return c.json({
		collectionIds: folderIds(save),
		saved: true,
		saveId: save._id.toString(),
	});
});

library.delete(
	"/saves/by-entry/:entryId",
	zValidator("param", personalEntryParam),
	async (c) => {
		const user = c.get("user") as { id: string };
		const { entryId } = c.req.valid("param");
		await deletePersonalSave(user.id, { entryId });
		return c.json({ ok: true });
	}
);

export { library };
