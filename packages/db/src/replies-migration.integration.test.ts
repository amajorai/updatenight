import { afterAll, beforeAll, expect, test } from "bun:test";
import { MongoClient, ObjectId } from "mongodb";
import {
	type MigrationCollection,
	type MigrationCollections,
	migrateDown,
	migrateUp,
} from "./replies-migration.ts";

// Runs against a real mongod when REPLIES_MIGRATION_TEST_MONGO_URL is set (a
// URL that ends with a slash), in a database of its own that is dropped at
// the end. The ids are ObjectIds, as in production.
const uri = process.env.REPLIES_MIGRATION_TEST_MONGO_URL;
const integration = uri ? test : test.skip;
const client = uri ? new MongoClient(uri) : undefined;
const database = `replies_migration_${crypto.randomUUID().replaceAll("-", "")}`;

const POST = new ObjectId();
const REACTION = new ObjectId();
const NEWS = new ObjectId().toString();
const FIRST = new ObjectId();
const ANSWER = new ObjectId();
const ON_NEWS = new ObjectId();
const at = new Date("2026-11-01T12:00:00.000Z");

function collections(): MigrationCollections {
	if (!client) {
		throw new Error("no test database");
	}
	const db = client.db(database);
	const collection = (name: string) =>
		db.collection(name) as unknown as MigrationCollection;
	return {
		posts: collection("communityposts"),
		profiles: collection("builderprofiles"),
		reactions: collection("itemreactions"),
		toId: (id) => new ObjectId(id),
	};
}

beforeAll(async () => {
	if (!client) {
		return;
	}
	await client.connect();
	const db = client.db(database);
	const reply = (id: ObjectId, extra: Record<string, unknown> = {}) => ({
		_id: id,
		authorHandle: "bo",
		authorId: "u2",
		authorName: "Bo",
		body: "Nice",
		createdAt: at,
		likedBy: ["u1"],
		...extra,
	});
	await db.collection("communityposts").insertOne({
		_id: POST,
		authorHandle: "ada",
		authorId: "u1",
		authorName: "Ada",
		body: "Shipped",
		comments: [reply(FIRST), reply(ANSWER, { parentId: FIRST.toString() })],
		createdAt: at,
		likedBy: [],
		ownerPublic: true,
		status: "published",
		tags: [],
		type: "launch",
	});
	await db.collection("itemreactions").insertOne({
		_id: REACTION,
		comments: [reply(ON_NEWS)],
		itemId: NEWS,
		itemType: "news",
		likedBy: [],
	});
	await db
		.collection("builderprofiles")
		.insertOne({ isPublic: true, userId: "u2" });
});

afterAll(async () => {
	if (!client) {
		return;
	}
	await client.db(database).dropDatabase();
	await client.close();
});

integration(
	"moves replies up, skips them a second time and brings them back",
	async () => {
		const db = (client as MongoClient).db(database);
		const posts = db.collection("communityposts");

		expect(await migrateUp(collections(), { apply: false })).toMatchObject({
			created: 3,
		});
		expect(await posts.countDocuments()).toBe(1);

		expect(await migrateUp(collections(), { apply: true })).toMatchObject({
			created: 3,
			skipped: 0,
		});
		const answer = await posts.findOne({ _id: ANSWER });
		expect(answer).toMatchObject({
			migratedFrom: { containerId: POST.toString(), kind: "post" },
			replyToId: FIRST.toString(),
			rootId: POST.toString(),
			type: "reply",
		});
		expect(await posts.findOne({ _id: POST })).toMatchObject({ replyCount: 1 });
		expect(await posts.findOne({ _id: POST })).not.toHaveProperty("comments");
		expect(await posts.findOne({ _id: ON_NEWS })).toMatchObject({
			replyToId: null,
			target: { itemId: NEWS, itemType: "news" },
		});

		expect(await migrateUp(collections(), { apply: true })).toMatchObject({
			created: 0,
			recounted: 0,
		});

		expect(await migrateDown(collections(), { apply: true })).toMatchObject({
			lostContainers: 0,
			removed: 3,
			restored: 3,
		});
		expect(await posts.countDocuments()).toBe(1);
		const restored = await posts.findOne({ _id: POST });
		expect(restored?.comments).toHaveLength(2);
		expect(restored?.comments[1]).toMatchObject({
			_id: ANSWER,
			parentId: FIRST.toString(),
		});
		const reaction = await db
			.collection("itemreactions")
			.findOne({ _id: REACTION });
		expect(reaction?.comments).toHaveLength(1);
	}
);
