import { describe, expect, it } from "bun:test";
import { ENTRY_TEXT_INDEX, Entry } from "./models/entry.model.ts";
import { NEWS_TEXT_INDEX, News } from "./models/news.model.ts";
import {
	planTextIndex,
	type StoredIndex,
	syncTextIndex,
	type TextIndexCollection,
} from "./text-index-sync.ts";

const OLD_ENTRY_INDEX: StoredIndex = {
	key: { _fts: "text", _ftsx: 1 },
	name: "name_text_tagline_text_description_text_categories_text_tags_text",
	weights: { categories: 1, description: 1, name: 1, tagline: 1, tags: 1 },
};
const OTHER_INDEXES: StoredIndex[] = [
	{ key: { _id: 1 }, name: "_id_" },
	{ key: { kind: 1, slug: 1 }, name: "kind_1_slug_1" },
	{ key: { tags: 1 }, name: "tags_1" },
];

function fakeCollection(initial: StoredIndex[]) {
	let stored = [...initial];
	const calls: string[] = [];
	const collection: TextIndexCollection = {
		indexes: () => Promise.resolve(stored.map((index) => ({ ...index }))),
		dropIndex: (name) => {
			calls.push(`drop ${name}`);
			if (!stored.some((index) => index.name === name)) {
				return Promise.reject(new Error("index not found"));
			}
			stored = stored.filter((index) => index.name !== name);
			return Promise.resolve();
		},
		createIndex: (fields, options) => {
			calls.push("create");
			if (stored.some((index) => index.key?._fts === "text")) {
				return Promise.reject(
					Object.assign(new Error("IndexOptionsConflict"), { code: 85 })
				);
			}
			const name = Object.keys(fields)
				.map((field) => `${field}_text`)
				.join("_");
			stored.push({
				key: { _fts: "text", _ftsx: 1 },
				name,
				weights: { ...options.weights },
			});
			return Promise.resolve(name);
		},
	};
	return { calls, collection, stored: () => stored };
}

describe("text index weights of the models", () => {
	it("weighs the name of an entry above tags, categories, tagline and description", () => {
		expect(ENTRY_TEXT_INDEX.weights).toEqual({
			name: 10,
			tags: 5,
			categories: 4,
			tagline: 3,
			description: 1,
		});
		const textIndexes = Entry.schema
			.indexes()
			.filter(([fields]) => Object.values(fields).includes("text"));

		expect(textIndexes).toHaveLength(1);
		expect(textIndexes[0]?.[0]).toEqual({
			name: "text",
			tagline: "text",
			description: "text",
			categories: "text",
			tags: "text",
		});
		expect(textIndexes[0]?.[1]).toMatchObject({
			weights: { name: 10, tags: 5, categories: 4, tagline: 3, description: 1 },
		});
	});

	it("gives the news one text index on title, summary and topics", () => {
		const textIndexes = News.schema
			.indexes()
			.filter(([fields]) => Object.values(fields).includes("text"));

		expect(textIndexes).toHaveLength(1);
		expect(textIndexes[0]?.[0]).toEqual({
			title: "text",
			summary: "text",
			topics: "text",
		});
		expect(textIndexes[0]?.[1]).toMatchObject({
			weights: NEWS_TEXT_INDEX.weights,
		});
		expect(NEWS_TEXT_INDEX.weights).toEqual({
			title: 10,
			topics: 5,
			summary: 1,
		});
	});
});

describe("planning a text index change", () => {
	it("creates the index where there is none", () => {
		expect(planTextIndex(OTHER_INDEXES, ENTRY_TEXT_INDEX)).toEqual({
			action: "create",
		});
		expect(planTextIndex([], ENTRY_TEXT_INDEX)).toEqual({ action: "create" });
	});

	it("leaves an index with the same weights alone, whatever the field order", () => {
		const current: StoredIndex = {
			...OLD_ENTRY_INDEX,
			weights: { tags: 5, description: 1, name: 10, tagline: 3, categories: 4 },
		};

		expect(
			planTextIndex([...OTHER_INDEXES, current], ENTRY_TEXT_INDEX)
		).toEqual({ action: "none", index: current.name as string });
	});

	it("replaces an index whose weights differ, and only that index", () => {
		expect(
			planTextIndex([...OTHER_INDEXES, OLD_ENTRY_INDEX], ENTRY_TEXT_INDEX)
		).toEqual({ action: "replace", drop: OLD_ENTRY_INDEX.name as string });
	});

	it("replaces an index over other fields", () => {
		const narrower: StoredIndex = {
			...OLD_ENTRY_INDEX,
			weights: { name: 10, tags: 5 },
		};
		const wider: StoredIndex = {
			...OLD_ENTRY_INDEX,
			weights: { ...ENTRY_TEXT_INDEX.weights, slug: 1 },
		};

		expect(planTextIndex([narrower], ENTRY_TEXT_INDEX).action).toBe("replace");
		expect(planTextIndex([wider], ENTRY_TEXT_INDEX).action).toBe("replace");
	});

	it("refuses a spec whose weights do not match its fields", () => {
		expect(() =>
			planTextIndex([], { fields: { name: "text" }, weights: {} })
		).toThrow();
		expect(() =>
			planTextIndex([], {
				fields: { name: "text" },
				weights: { title: 10 },
			})
		).toThrow();
		expect(() =>
			planTextIndex([], { fields: { name: "text" }, weights: { name: 0 } })
		).toThrow();
	});
});

describe("syncing a text index", () => {
	it("only reads on a dry run", async () => {
		const fake = fakeCollection([...OTHER_INDEXES, OLD_ENTRY_INDEX]);

		const result = await syncTextIndex(fake.collection, ENTRY_TEXT_INDEX, {
			apply: false,
		});

		expect(result).toEqual({
			applied: false,
			plan: { action: "replace", drop: OLD_ENTRY_INDEX.name as string },
		});
		expect(fake.calls).toEqual([]);
		expect(fake.stored()).toHaveLength(4);
	});

	it("drops and rebuilds the index when the weights differ and keeps every other index", async () => {
		const fake = fakeCollection([...OTHER_INDEXES, OLD_ENTRY_INDEX]);

		const result = await syncTextIndex(fake.collection, ENTRY_TEXT_INDEX, {
			apply: true,
		});

		expect(result.applied).toBe(true);
		expect(fake.calls).toEqual([`drop ${OLD_ENTRY_INDEX.name}`, "create"]);
		expect(
			fake
				.stored()
				.map((index) => index.name)
				.sort()
		).toEqual(
			[
				"_id_",
				"kind_1_slug_1",
				"tags_1",
				"name_text_tagline_text_description_text_categories_text_tags_text",
			].sort()
		);
		expect(
			fake.stored().find((index) => index.key?._fts === "text")?.weights
		).toEqual({ ...ENTRY_TEXT_INDEX.weights });
	});

	it("does nothing on a second run", async () => {
		const fake = fakeCollection([...OTHER_INDEXES, OLD_ENTRY_INDEX]);
		await syncTextIndex(fake.collection, ENTRY_TEXT_INDEX, { apply: true });
		fake.calls.length = 0;

		const again = await syncTextIndex(fake.collection, ENTRY_TEXT_INDEX, {
			apply: true,
		});

		expect(again.applied).toBe(false);
		expect(again.plan.action).toBe("none");
		expect(fake.calls).toEqual([]);
	});

	it("creates the index without a drop where there is none", async () => {
		const fake = fakeCollection(OTHER_INDEXES);

		const result = await syncTextIndex(fake.collection, NEWS_TEXT_INDEX, {
			apply: true,
		});

		expect(result).toEqual({ applied: true, plan: { action: "create" } });
		expect(fake.calls).toEqual(["create"]);
	});

	it("treats a collection that does not exist yet as one without indexes", async () => {
		const fake = fakeCollection([]);
		fake.collection.indexes = () =>
			Promise.reject(
				Object.assign(new Error("ns does not exist"), { code: 26 })
			);

		const result = await syncTextIndex(fake.collection, NEWS_TEXT_INDEX, {
			apply: false,
		});

		expect(result.plan).toEqual({ action: "create" });
	});

	it("passes on any other failure to read the indexes", async () => {
		const fake = fakeCollection([]);
		fake.collection.indexes = () =>
			Promise.reject(Object.assign(new Error("not authorized"), { code: 13 }));

		await expect(
			syncTextIndex(fake.collection, NEWS_TEXT_INDEX, { apply: true })
		).rejects.toThrow("not authorized");
		expect(fake.calls).toEqual([]);
	});

	it("says so when the old index is gone and the new one could not be built", async () => {
		const fake = fakeCollection([OLD_ENTRY_INDEX]);
		fake.collection.createIndex = () => Promise.reject(new Error("disk full"));

		await expect(
			syncTextIndex(fake.collection, ENTRY_TEXT_INDEX, { apply: true })
		).rejects.toThrow("could not be built");
	});
});
