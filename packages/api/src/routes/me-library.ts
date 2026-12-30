import { zValidator } from "@hono/zod-validator";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { isObjectId } from "@updatenight/db/object-id";
import { Hono } from "hono";
import { connectedDb } from "../lib/connected-db.ts";
import {
	type EntryRef,
	type FolderRef,
	LIBRARY_ITEM_MAX,
	type LibraryItemInput,
	libraryItemAnswer,
	libraryItemInput,
	libraryListQuery,
	literalPattern,
	NO_FOLDER,
	type StoredLibraryItem,
	urlKey,
} from "../lib/library-items.ts";
import { mergeLibraryItem, type NotAddedPart } from "../lib/library-merge.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

/**
 * The private library of pages saved from the browser extension, under
 * /me/library, and the folders a save can go in, under /me/folders.
 * Contract: apps/web/docs/self-library-contract-extension.md.
 *
 * Only the owner can read, find or delete an item: every query filters on
 * the signed-in user's id, and an id that is someone else's answers 404 the
 * same as one that does not exist.
 */
const meLibrary = new Hono<AppEnv>();

meLibrary.use("/library/*", requireUserMiddleware());
meLibrary.use("/folders", requireUserMiddleware());

type Doc = Record<string, unknown>;

function viewerId(c: { get: (key: "user") => unknown }): string {
	return (c.get("user") as { id: string }).id;
}

const HTTPS_LOGO = /^https:\/\//;

/** The folders and directory entries the items point to, as their owner may see them. */
async function refsFor(userId: string, items: StoredLibraryItem[]) {
	const { Collection, Entry } = await connectedDb();
	const folderIds = [
		...new Set(items.map((item) => item.folderId).filter(Boolean)),
	];
	const entryIds = [
		...new Set(items.map((item) => item.entryId).filter(Boolean)),
	];
	const [folderRows, entryRows] = await Promise.all([
		folderIds.length
			? (Collection.find({ _id: { $in: folderIds }, userId })
					.select("name")
					.lean() as Promise<Doc[]>)
			: Promise.resolve([] as Doc[]),
		entryIds.length
			? (Entry.find({ _id: { $in: entryIds }, status: "published" })
					.select("kind slug name logo")
					.lean() as Promise<Doc[]>)
			: Promise.resolve([] as Doc[]),
	]);
	const folders = new Map<string, FolderRef>(
		folderRows.map((row) => [
			String(row._id),
			{ _id: String(row._id), name: String(row.name ?? "") },
		])
	);
	const entries = new Map<string, EntryRef>(
		entryRows.map((row) => {
			const logo = typeof row.logo === "string" ? row.logo.trim() : "";
			return [
				String(row._id),
				{
					_id: String(row._id),
					kind: String(row.kind ?? ""),
					slug: String(row.slug ?? ""),
					name: String(row.name ?? ""),
					logo: HTTPS_LOGO.test(logo) ? logo : null,
				},
			];
		})
	);
	return { folders, entries };
}

async function answers(userId: string, items: StoredLibraryItem[]) {
	const { folders, entries } = await refsFor(userId, items);
	return items.map((item) => libraryItemAnswer(item, folders, entries));
}

async function answer(userId: string, item: StoredLibraryItem) {
	const [one] = await answers(userId, [item]);
	return one;
}

/** The saved item for any of these address keys, or null. */
async function findByKeys(
	userId: string,
	keys: string[]
): Promise<StoredLibraryItem | null> {
	const { LibraryItem } = await connectedDb();
	return (await LibraryItem.findOne({
		userId,
		$or: [{ urlKey: { $in: keys } }, { canonicalKey: { $in: keys } }],
	}).lean()) as StoredLibraryItem | null;
}

/** A folder id the user owns, or null for none or one that is not theirs. */
async function ownedFolder(
	userId: string,
	folderId: string | null
): Promise<string | null> {
	if (!folderId) {
		return null;
	}
	const { Collection } = await connectedDb();
	return (await Collection.exists({ _id: folderId, userId })) ? folderId : null;
}

/**
 * What an item's folder has to be to be listed. A deleted folder stays named
 * on its items, so "no folder" means none of the folders the person has.
 */
async function folderFilter(
	userId: string,
	folderId: string
): Promise<unknown> {
	if (folderId !== NO_FOLDER) {
		return folderId.toLowerCase();
	}
	const { Collection } = await connectedDb();
	const folders = (await Collection.find({ userId })
		.select("_id")
		.lean()) as Doc[];
	return { $nin: folders.map((folder) => String(folder._id)) };
}

// GET /me/library/items: the person's saves, newest first, a page at a time.
// q searches the title, address, description, note, site and tags. folderId
// is the id of a folder, or "none" for the items in no folder.
meLibrary.get("/library/items", async (c) => {
	const parsed = libraryListQuery.safeParse(c.req.query());
	if (!parsed.success) {
		return c.json({ error: "Invalid search." }, 400);
	}
	const { q, type, folderId, before, limit } = parsed.data;
	const userId = viewerId(c);
	const filter: Doc = { userId };
	if (type) {
		filter.type = type;
	}
	if (folderId) {
		filter.folderId = await folderFilter(userId, folderId);
	}
	if (before) {
		filter._id = { $lt: before.toLowerCase() };
	}
	if (q) {
		const pattern = { $regex: literalPattern(q), $options: "i" };
		filter.$or = [
			"title",
			"url",
			"description",
			"note",
			"siteName",
			"tags",
		].map((field) => ({ [field]: pattern }));
	}
	const { LibraryItem } = await connectedDb();
	const rows = (await LibraryItem.find(filter)
		.sort({ _id: -1 })
		.limit(limit + 1)
		.lean()) as unknown as StoredLibraryItem[];
	const page = rows.slice(0, limit);
	const last = page.at(-1);
	return c.json({
		items: await answers(userId, page),
		nextBefore: rows.length > limit && last ? String(last._id) : null,
	});
});

// GET /me/library/lookup?url=: is this page already in the library?
meLibrary.get("/library/lookup", async (c) => {
	const key = urlKey(c.req.query("url") ?? "");
	if (!key) {
		return c.json({ error: "Send an http or https address." }, 400);
	}
	const userId = viewerId(c);
	const item = await findByKeys(userId, [key]);
	return c.json({ item: item ? await answer(userId, item) : null });
});

function firstIssue(error: {
	issues: { message: string; path: PropertyKey[] }[];
}): string {
	const issue = error.issues[0];
	if (!issue) {
		return "Invalid save.";
	}
	const field = issue.path.map(String).join(".");
	return field ? `${field}: ${issue.message}` : issue.message;
}

async function createItem(userId: string, body: LibraryItemInput) {
	const { LibraryItem } = await connectedDb();
	const key = urlKey(body.url) as string;
	const canonicalKey = body.canonicalUrl ? urlKey(body.canonicalUrl) : null;
	const created = await LibraryItem.create({
		...body,
		userId,
		urlKey: key,
		canonicalKey,
		pageKeys: canonicalKey ? [...new Set([key, canonicalKey])] : [key],
		folderId: await ownedFolder(userId, body.folderId),
	});
	return (
		typeof created.toObject === "function" ? created.toObject() : created
	) as StoredLibraryItem;
}

/**
 * Adds what is new in `body` to the save of the page that is there. The write
 * counts only on the save as it was read, so two at once lose nothing.
 */
async function addToItem(
	userId: string,
	item: StoredLibraryItem,
	body: LibraryItemInput,
	triesLeft = 5
): Promise<{
	added: boolean;
	item: StoredLibraryItem;
	notAdded: NotAddedPart[];
}> {
	const { notAdded, set } = mergeLibraryItem(item, body);
	if (!set) {
		return { added: false, item, notAdded };
	}
	const { LibraryItem } = await connectedDb();
	const mine = { _id: String(item._id), userId };
	const updated = await LibraryItem.findOneAndUpdate(
		{ ...mine, updatedAt: item.updatedAt as Date | undefined },
		{ $set: set },
		{ new: true }
	).lean<StoredLibraryItem | null>();
	if (updated) {
		return { added: true, item: updated, notAdded };
	}
	const row = await LibraryItem.findOne(mine).lean<StoredLibraryItem | null>();
	if (!row || triesLeft <= 1) {
		throw new Error("The saved page changed while it was written.");
	}
	return addToItem(userId, row, body, triesLeft - 1);
}

async function existingAnswer(
	userId: string,
	existing: StoredLibraryItem,
	body: LibraryItemInput
) {
	const { added, item, notAdded } = await addToItem(userId, existing, body);
	return { added, created: false, item: await answer(userId, item), notAdded };
}

// POST /me/library/items: saves a page. A page that is already saved (same
// address or canonical address) answers the existing item with 200, with the
// new tags, note, selection and picture added to it.
meLibrary.post(
	"/library/items",
	zValidator("json", libraryItemInput, (result, c) => {
		if (!result.success) {
			return c.json({ error: firstIssue(result.error) }, 400);
		}
	}),
	async (c) => {
		const userId = viewerId(c);
		const body = c.req.valid("json");
		const key = urlKey(body.url) as string;
		const canonicalKey = body.canonicalUrl ? urlKey(body.canonicalUrl) : null;
		const keys =
			canonicalKey && canonicalKey !== key ? [key, canonicalKey] : [key];
		const existing = await findByKeys(userId, keys);
		if (existing) {
			return c.json(await existingAnswer(userId, existing, body));
		}
		const { LibraryItem } = await connectedDb();
		if ((await LibraryItem.countDocuments({ userId })) >= LIBRARY_ITEM_MAX) {
			return c.json(
				{
					error: `Saved holds ${LIBRARY_ITEM_MAX} pages, the most it keeps. Delete some to save more.`,
				},
				429
			);
		}
		try {
			const item = await createItem(userId, body);
			return c.json({ item: await answer(userId, item), created: true }, 201);
		} catch (error) {
			// Two saves of one page at once: answer with the one that won.
			const winner = isDuplicateKeyError(error)
				? await findByKeys(userId, keys)
				: null;
			if (!winner) {
				throw error;
			}
			return c.json(await existingAnswer(userId, winner, body));
		}
	}
);

// DELETE /me/library/items/:id: removes one of the person's saves.
meLibrary.delete("/library/items/:id", async (c) => {
	const id = c.req.param("id");
	if (!isObjectId(id)) {
		return c.json({ error: "Not found" }, 404);
	}
	const { LibraryItem } = await connectedDb();
	const result = (await LibraryItem.deleteOne({
		_id: id.toLowerCase(),
		userId: viewerId(c),
	})) as { deletedCount?: number };
	if (!result.deletedCount) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json({ ok: true });
});

// GET /me/folders: the person's folders, newest first, with how many saved
// pages each holds.
meLibrary.get("/folders", async (c) => {
	const userId = viewerId(c);
	const { Collection, LibraryItem } = await connectedDb();
	const [folders, counts] = await Promise.all([
		Collection.find({ userId }).sort({ createdAt: -1 }).lean() as Promise<
			Doc[]
		>,
		LibraryItem.aggregate([
			{ $match: { userId } },
			{ $group: { _id: "$folderId", itemCount: { $sum: 1 } } },
		]) as Promise<{ _id: unknown; itemCount: number }[]>,
	]);
	const countOf = new Map(
		counts.map((row) => [String(row._id), row.itemCount])
	);
	const answered = folders.map((folder) => ({
		_id: String(folder._id),
		name: String(folder.name ?? ""),
		itemCount: countOf.get(String(folder._id)) ?? 0,
	}));
	const sum = (rows: { itemCount: number }[]) =>
		rows.reduce((total, { itemCount }) => total + itemCount, 0);
	return c.json({
		folders: answered,
		// Also the pages of a folder that was deleted.
		unfiledCount: sum(counts) - sum(answered),
	});
});

export { meLibrary };
