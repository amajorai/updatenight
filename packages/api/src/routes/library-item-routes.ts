import { zValidator } from "@hono/zod-validator";
import { isObjectId } from "@updatenight/db/object-id";
import { Hono } from "hono";
import { z } from "zod";
import {
	MAX_SAVED_ITEMS_CHECK,
	parseSavedItemKeys,
	savedItemKeys,
	savedItemRef,
	savedItemsPage,
	saveItem,
	unsaveItem,
} from "../lib/saved-items.ts";
import type { AppEnv } from "../types.ts";

// The saved posts and news stories of the signed-in person. Mounted under
// /api/library/items by library.ts, which lets only signed-in people in.
const libraryItems = new Hono<AppEnv>();

const listQuery = z.object({
	before: z.string().refine(isObjectId, "Invalid id.").optional(),
	limit: z.coerce.number().int().min(1).max(50).default(20),
});

const checkQuery = z.object({
	ids: z
		.string()
		.min(1)
		.max(MAX_SAVED_ITEMS_CHECK * 32),
});

const NO_SUCH_ITEM = { error: "This post or story is not available." };

libraryItems.get("/", zValidator("query", listQuery), async (c) => {
	const user = c.get("user") as { id: string };
	return c.json(await savedItemsPage(user.id, c.req.valid("query")));
});

// Which of the rows on screen are saved: "post:<id>,news:<id>".
libraryItems.get("/check", zValidator("query", checkQuery), async (c) => {
	const user = c.get("user") as { id: string };
	const refs = parseSavedItemKeys(c.req.valid("query").ids);
	return c.json({ saved: await savedItemKeys(user.id, refs) });
});

// PUT and DELETE say what the person wants, so one that arrives twice does
// no harm.
libraryItems.put("/:type/:id", async (c) => {
	const user = c.get("user") as { id: string };
	const ref = savedItemRef(c.req.param("type"), c.req.param("id"));
	if (!(ref && (await saveItem(user.id, ref)))) {
		return c.json(NO_SUCH_ITEM, 404);
	}
	return c.json({ saved: true });
});

libraryItems.delete("/:type/:id", async (c) => {
	const user = c.get("user") as { id: string };
	const ref = savedItemRef(c.req.param("type"), c.req.param("id"));
	if (!ref) {
		return c.json(NO_SUCH_ITEM, 404);
	}
	await unsaveItem(user.id, ref);
	return c.json({ saved: false });
});

export { libraryItems };
