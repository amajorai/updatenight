import { describe, expect, test } from "bun:test";
import { News } from "./news.model.ts";

describe("the compiled article of a story", () => {
	test("an old story has none", () => {
		const story = new News({ title: "Old" }).toObject();
		expect(story.compiled).toBeUndefined();
		expect(story.compileState).toBeUndefined();
	});

	test("keeps its sentences with the places of their sources", () => {
		const compiled = {
			compiledAt: new Date("2026-12-01T00:00:00Z"),
			paragraphs: [{ sentences: [{ sources: [0, 1], text: "It is out." }] }],
			sources: [
				{ name: "A", url: "https://a.example/1" },
				{ name: "B", url: "https://b.example/2" },
			],
		};
		expect(new News({ compiled }).toObject().compiled).toEqual(compiled);
	});

	test("the compiler's notes are left out of queries that do not name them", () => {
		expect(News.schema.path("compileState").options.select).toBe(false);
	});
});
