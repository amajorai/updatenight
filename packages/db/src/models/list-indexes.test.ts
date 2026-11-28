import { describe, expect, it } from "bun:test";
import { Entry } from "./entry.model";
import { News } from "./news.model";

const keysOf = (model: typeof Entry) =>
	model.schema.indexes().map(([keys]) => JSON.stringify(keys));

describe("indexes behind the public list queries", () => {
	it("covers published entry lists, category lists and brand lists", () => {
		const keys = keysOf(Entry);

		expect(keys).toContain(JSON.stringify({ status: 1, publishedAt: -1 }));
		expect(keys).toContain(
			JSON.stringify({ status: 1, kind: 1, categories: 1, publishedAt: -1 })
		);
		expect(keys).toContain(
			JSON.stringify({ brandId: 1, status: 1, publishedAt: -1 })
		);
	});

	it("covers the published news timeline", () => {
		expect(keysOf(News)).toContain(JSON.stringify({ status: 1, postedAt: -1 }));
	});
});
