import { beforeEach, describe, expect, it } from "bun:test";
import {
	type MigrationCollection,
	type MigrationCollections,
	migrateDown,
	migrateUp,
	type Row,
} from "./replies-migration.ts";
import {
	applyUpdate,
	matchesFilter,
	sameValue,
} from "./testing/memory-mongo.ts";

// The replies migration on in-memory collections. The ids are 24-hex
// strings; replies-migration.integration.test.ts runs it on a real mongod
// with ObjectIds.

type MemoryCollection = MigrationCollection & { rows: Row[] };

function memoryCollection(rows: Row[]): MemoryCollection {
	const matching = (filter: Row) =>
		rows.filter((row) => matchesFilter(row, filter));
	return {
		rows,
		countDocuments: (filter) => Promise.resolve(matching(filter).length),
		deleteMany: (filter) => {
			const gone = matching(filter);
			for (const row of gone) {
				rows.splice(rows.indexOf(row), 1);
			}
			return Promise.resolve({ deletedCount: gone.length });
		},
		find: (filter) => ({
			toArray: () =>
				Promise.resolve(matching(filter).map((row) => structuredClone(row))),
		}),
		insertOne: (row) => {
			if (rows.some((stored) => sameValue(stored._id, row._id))) {
				return Promise.reject(new Error("E11000 duplicate key"));
			}
			rows.push(structuredClone(row));
			return Promise.resolve({ insertedId: row._id });
		},
		updateOne: (filter, update, options) => {
			const row = matching(filter)[0];
			if (row) {
				applyUpdate(row, update);
				return Promise.resolve({ matchedCount: 1, upsertedCount: 0 });
			}
			if (!options?.upsert) {
				return Promise.resolve({ matchedCount: 0, upsertedCount: 0 });
			}
			const created: Row = Object.fromEntries(
				Object.entries(filter).filter(([key]) => !key.startsWith("$"))
			);
			applyUpdate(created, update, true);
			rows.push(created);
			return Promise.resolve({ matchedCount: 0, upsertedCount: 1 });
		},
	};
}

const hex = (n: number) => n.toString(16).padStart(24, "0");
const POST = hex(0x1_00);
const PRIVATE_POST = hex(0x1_01);
const NEW_POST = hex(0x1_02);
const NEWS_REACTION = hex(0x2_00);
const ENTRY_REACTION = hex(0x2_01);
const NEWS = hex(0x3_00);
const ENTRY = hex(0x3_01);
const [C1, C2, C3, C4, C5, C6, C7] = [1, 2, 3, 4, 5, 6, 7].map((n) =>
	hex(0x10 + n)
) as [string, string, string, string, string, string, string];

const at = (minute: number) => new Date(Date.UTC(2026, 10, 1, 12, minute));

function comment(
	id: string,
	authorId: string,
	minute: number,
	extra: Row = {}
): Row {
	return {
		_id: id,
		authorHandle: `${authorId}-handle`,
		authorId,
		authorName: `${authorId} name`,
		body: `reply ${id.slice(-2)}`,
		createdAt: at(minute),
		likedBy: [],
		...extra,
	};
}

function post(id: string, extra: Row = {}): Row {
	return {
		_id: id,
		authorHandle: "ada",
		authorId: "u1",
		authorName: "Ada",
		body: "A post",
		createdAt: at(0),
		likedBy: [],
		ownerPublic: true,
		status: "published",
		tags: [],
		type: "discussion",
		updatedAt: at(0),
		...extra,
	};
}

let db: {
	posts: MemoryCollection;
	profiles: MemoryCollection;
	reactions: MemoryCollection;
};
let collections: MigrationCollections;

beforeEach(() => {
	db = {
		posts: memoryCollection([
			post(POST, {
				comments: [
					comment(C1, "u1", 1),
					comment(C2, "u2", 2, { parentId: C1 }),
					// Its parent reply is gone: it answers the post.
					comment(C3, "u3", 3, { parentId: hex(0xde_ad) }),
					comment(C4, "u1", 4, { likedBy: ["u2", "u3"] }),
				],
			}),
			post(PRIVATE_POST, {
				comments: [comment(C5, "u3", 5)],
				ownerPublic: false,
			}),
			post(NEW_POST),
		]),
		profiles: memoryCollection([
			{ _id: hex(0x4_00), isPublic: true, userId: "u1" },
			{ _id: hex(0x4_01), isPublic: false, userId: "u2" },
		]),
		reactions: memoryCollection([
			{
				_id: NEWS_REACTION,
				comments: [
					comment(C6, "u1", 6),
					comment(C7, "u2", 7, { parentId: C6 }),
				],
				itemId: NEWS,
				itemType: "news",
				likedBy: ["u9"],
			},
			{
				_id: ENTRY_REACTION,
				comments: [],
				itemId: ENTRY,
				itemType: "entry",
				likedBy: [],
			},
		]),
	};
	collections = { ...db, toId: (id) => id };
});

const byId = (id: string) => db.posts.rows.find((row) => row._id === id);
const snapshot = () =>
	structuredClone({
		posts: db.posts.rows,
		profiles: db.profiles.rows,
		reactions: db.reactions.rows,
	});

describe("replies migration up", () => {
	it("plans the move in a dry run and writes nothing", async () => {
		const before = snapshot();
		const report = await migrateUp(collections, { apply: false });

		expect(report).toMatchObject({
			created: 7,
			itemContainers: 2,
			postContainers: 2,
			skipped: 0,
		});
		// The three stored posts have no count yet; two replies get answers.
		expect(report.recounted).toBe(5);
		expect(snapshot()).toEqual(before);
	});

	it("makes every embedded reply a post in its thread and drops the arrays", async () => {
		const report = await migrateUp(collections, { apply: true });

		expect(report).toMatchObject({ created: 7, skipped: 0 });
		expect(byId(C1)).toEqual({
			_id: C1,
			authorHandle: "u1-handle",
			authorId: "u1",
			authorName: "u1 name",
			body: "reply 11",
			createdAt: at(1),
			deletedAt: null,
			likedBy: [],
			migratedFrom: { containerId: POST, kind: "post" },
			ownerPublic: true,
			replyCount: 1,
			replyToId: POST,
			rootId: POST,
			status: "published",
			tags: [],
			target: null,
			type: "reply",
			updatedAt: at(1),
		});
		expect(byId(C2)).toMatchObject({
			ownerPublic: false,
			replyToId: C1,
			rootId: POST,
		});
		expect(byId(C3)).toMatchObject({ replyToId: POST, rootId: POST });
		expect(byId(C4)?.likedBy).toEqual(["u2", "u3"]);
		// No profile: as public as the post it answered.
		expect(byId(C5)?.ownerPublic).toBe(false);
		expect(byId(C6)).toMatchObject({
			migratedFrom: { containerId: NEWS_REACTION, kind: "item" },
			ownerPublic: true,
			replyCount: 1,
			replyToId: null,
			rootId: null,
			target: { itemId: NEWS, itemType: "news" },
		});
		expect(byId(C7)).toMatchObject({
			replyToId: C6,
			rootId: null,
			target: { itemId: NEWS, itemType: "news" },
		});

		expect(byId(POST)).not.toHaveProperty("comments");
		expect(byId(POST)?.replyCount).toBe(3);
		expect(byId(PRIVATE_POST)?.replyCount).toBe(1);
		expect(byId(NEW_POST)?.replyCount).toBe(0);
		for (const reaction of db.reactions.rows) {
			expect(reaction).not.toHaveProperty("comments");
		}
		expect(db.reactions.rows[0]?.likedBy).toEqual(["u9"]);
	});

	it("does nothing the second time, and finishes a run that stopped", async () => {
		await migrateUp(collections, { apply: true });
		const after = snapshot();

		expect(await migrateUp(collections, { apply: true })).toEqual({
			changedSince: 0,
			created: 0,
			itemContainers: 0,
			postContainers: 0,
			recounted: 0,
			skipped: 0,
		});
		expect(snapshot()).toEqual(after);

		// A run that stopped after the inserts but before the array went.
		const stopped = byId(POST) as Row;
		stopped.comments = [comment(C1, "u1", 1), comment(C4, "u1", 4)];
		const again = await migrateUp(collections, { apply: true });

		expect(again).toMatchObject({ created: 0, postContainers: 1, skipped: 2 });
		expect(byId(POST)).not.toHaveProperty("comments");
		expect(db.posts.rows).toHaveLength(after.posts.length);
	});

	it("keeps an array a reply joined during the run, for the next run", async () => {
		const update = db.posts.updateOne;
		let joined = false;
		db.posts.updateOne = (filter, change, options) => {
			// The old code adds a reply after the run read the post.
			if (!joined && "$unset" in change) {
				joined = true;
				const row = byId(POST) as Row;
				row.comments = [
					...(row.comments as Row[]),
					comment(hex(0x18), "u2", 8),
				];
			}
			return update(filter, change, options);
		};
		const first = await migrateUp(collections, { apply: true });

		expect(first).toMatchObject({ changedSince: 1, created: 7 });
		expect(byId(POST)?.comments).toHaveLength(5);

		db.posts.updateOne = update;
		const second = await migrateUp(collections, { apply: true });

		expect(second).toMatchObject({
			changedSince: 0,
			created: 1,
			postContainers: 1,
			skipped: 4,
		});
		expect(byId(POST)).not.toHaveProperty("comments");
		expect(byId(hex(0x18))).toMatchObject({ replyToId: POST, rootId: POST });
		expect(byId(POST)?.replyCount).toBe(4);
	});
});

describe("replies migration down", () => {
	beforeEach(async () => {
		await migrateUp(collections, { apply: true });
		// After the migration: a moderator hides one reply, and two new
		// replies arrive, one under a migrated reply.
		applyUpdate(byId(C4) as Row, { $set: { status: "hidden" } });
		db.posts.rows.push(
			post(hex(0x5_00), {
				replyToId: C1,
				rootId: POST,
				type: "reply",
			}),
			post(hex(0x5_01), {
				replyToId: POST,
				rootId: POST,
				type: "reply",
			})
		);
	});

	it("reports in a dry run and writes nothing", async () => {
		const before = snapshot();
		const report = await migrateDown(collections, { apply: false });

		expect(report).toMatchObject({
			lostContainers: 0,
			orphanedAfterMigration: 1,
			removed: 7,
			repliesAfterMigration: 2,
			restored: 6,
		});
		expect(snapshot()).toEqual(before);
	});

	it("puts the replies back into their arrays and leaves later replies alone", async () => {
		const report = await migrateDown(collections, { apply: true });

		expect(report).toMatchObject({
			lostContainers: 0,
			orphanedAfterMigration: 1,
			removed: 7,
			repliesAfterMigration: 2,
			restored: 6,
		});
		expect(byId(POST)?.comments).toEqual([
			comment(C1, "u1", 1),
			comment(C2, "u2", 2, { parentId: C1 }),
			comment(C3, "u3", 3),
		]);
		expect(byId(PRIVATE_POST)?.comments).toEqual([comment(C5, "u3", 5)]);
		expect(db.reactions.rows[0]?.comments).toEqual([
			comment(C6, "u1", 6),
			comment(C7, "u2", 7, { parentId: C6 }),
		]);
		expect(db.reactions.rows[0]?.likedBy).toEqual(["u9"]);
		expect(db.posts.rows.map((row) => row._id).sort()).toEqual(
			[POST, PRIVATE_POST, NEW_POST, hex(0x5_00), hex(0x5_01)].sort()
		);
		// Only the reply written after the migration still counts.
		expect(byId(POST)?.replyCount).toBe(1);
		expect(byId(PRIVATE_POST)?.replyCount).toBe(0);
	});

	it("counts a post that is gone, and brings back a removed item reaction", async () => {
		db.posts.rows.splice(db.posts.rows.indexOf(byId(PRIVATE_POST) as Row), 1);
		db.reactions.rows.splice(0, 1);
		const report = await migrateDown(collections, { apply: true });

		expect(report).toMatchObject({ lostContainers: 1, restored: 5 });
		expect(db.reactions.rows).toContainEqual(
			expect.objectContaining({
				comments: [
					comment(C6, "u1", 6),
					comment(C7, "u2", 7, { parentId: C6 }),
				],
				itemId: NEWS,
				itemType: "news",
				likedBy: [],
			})
		);
	});

	it("comes back up to the same posts", async () => {
		const migrated = db.posts.rows
			.filter((row) => row.migratedFrom && row.status === "published")
			.map((row) => row._id)
			.sort();
		await migrateDown(collections, { apply: true });
		const report = await migrateUp(collections, { apply: true });

		expect(report.created).toBe(6);
		expect(
			db.posts.rows
				.filter((row) => row.migratedFrom)
				.map((row) => row._id)
				.sort()
		).toEqual(migrated);
		expect(byId(C1)?.replyCount).toBe(2);
	});
});
