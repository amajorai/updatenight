import { afterAll, beforeAll, expect, test } from "bun:test";
import { type Collection, type Document, MongoClient } from "mongodb";
import { ENTRY_TEXT_INDEX } from "./models/entry.model.ts";
import { NEWS_TEXT_INDEX } from "./models/news.model.ts";
import {
	type StoredIndex,
	syncTextIndex,
	type TextIndexCollection,
} from "./text-index-sync.ts";

// Runs against a real mongod when TEXT_INDEX_TEST_MONGO_URL is set (a URL
// that ends with a slash), in a database of its own that is dropped at the
// end.
const uri = process.env.TEXT_INDEX_TEST_MONGO_URL;
const integration = uri ? test : test.skip;
const client = uri ? new MongoClient(uri) : undefined;
const database = `text_index_sync_${crypto.randomUUID().replaceAll("-", "")}`;

const OLD_FIELDS = {
	name: "text",
	tagline: "text",
	description: "text",
	categories: "text",
	tags: "text",
} as const;

function entries(): Collection<Document> {
	if (!client) {
		throw new Error("no test database");
	}
	return client.db(database).collection("entries");
}

const asSyncTarget = (collection: Collection<Document>) =>
	collection as unknown as TextIndexCollection;

async function textIndex(
	collection: Collection<Document>
): Promise<StoredIndex | undefined> {
	const indexes = (await collection.indexes()) as StoredIndex[];
	return indexes.find((index) => index.key?._fts === "text");
}

beforeAll(async () => {
	if (!client) {
		return;
	}
	await client.connect();
	const collection = entries();
	await collection.insertMany([
		{
			slug: "in-description",
			name: "Grid Kit",
			tagline: "Layout helpers",
			description: "Has a sortable table, a table header and a table footer.",
			categories: [],
			tags: [],
			status: "published",
		},
		{
			slug: "in-name",
			name: "Table",
			tagline: "Rows and columns",
			description: "Shows rows.",
			categories: [],
			tags: [],
			status: "published",
		},
	]);
	// The state of a database from before the weights: the unweighted index
	// and one other index that must survive.
	await collection.createIndex(OLD_FIELDS);
	await collection.createIndex({ slug: 1 }, { unique: true });
});

afterAll(async () => {
	if (client) {
		await client.db(database).dropDatabase();
		await client.close();
	}
});

integration(
	"a plain index build with the new weights does not replace the old index",
	async () => {
		const collection = entries();

		// This is what the automatic index build of a server start attempts.
		await expect(
			collection.createIndex(
				{ ...ENTRY_TEXT_INDEX.fields },
				{ weights: { ...ENTRY_TEXT_INDEX.weights } }
			)
		).rejects.toThrow();
		expect((await textIndex(collection))?.weights).toEqual({
			categories: 1,
			description: 1,
			name: 1,
			tagline: 1,
			tags: 1,
		});
	},
	120_000
);

integration(
	"a dry run changes nothing, the sync replaces only the text index, and a second run leaves it alone",
	async () => {
		const collection = entries();
		const before = await textIndex(collection);

		const dryRun = await syncTextIndex(
			asSyncTarget(collection),
			ENTRY_TEXT_INDEX,
			{ apply: false }
		);
		expect(dryRun).toEqual({
			applied: false,
			plan: { action: "replace", drop: before?.name as string },
		});
		expect(await textIndex(collection)).toEqual(before);

		const applied = await syncTextIndex(
			asSyncTarget(collection),
			ENTRY_TEXT_INDEX,
			{ apply: true }
		);
		expect(applied.applied).toBe(true);
		expect((await textIndex(collection))?.weights).toEqual({
			...ENTRY_TEXT_INDEX.weights,
		});
		const names = (await collection.indexes()).map((index) => index.name);
		expect(names).toContain("slug_1");
		expect(names).toContain("_id_");
		expect(names).toHaveLength(3);

		const again = await syncTextIndex(
			asSyncTarget(collection),
			ENTRY_TEXT_INDEX,
			{ apply: true }
		);
		expect(again.applied).toBe(false);
		expect(again.plan.action).toBe("none");
	},
	120_000
);

integration(
	"with the weights a hit in the name ranks above repeated hits in the description",
	async () => {
		const ranked = await entries()
			.find(
				{ $text: { $search: "table" } },
				{ projection: { slug: 1, score: { $meta: "textScore" } } }
			)
			.sort({ score: { $meta: "textScore" } })
			.toArray();

		expect(ranked.map((row) => row.slug)).toEqual([
			"in-name",
			"in-description",
		]);
	},
	120_000
);

integration(
	"creates the index on a collection that has none, also one that does not exist yet",
	async () => {
		if (!client) {
			throw new Error("no test database");
		}
		const news = client.db(database).collection("news");

		const result = await syncTextIndex(asSyncTarget(news), NEWS_TEXT_INDEX, {
			apply: true,
		});

		expect(result).toEqual({ applied: true, plan: { action: "create" } });
		expect((await textIndex(news))?.weights).toEqual({
			...NEWS_TEXT_INDEX.weights,
		});
	},
	120_000
);
