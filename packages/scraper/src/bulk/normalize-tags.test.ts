import { describe, expect, test } from "bun:test";
import { canonicalTag } from "@updatenight/types/tags";
import { FakeEntryModel } from "../testing/fake-entry-model.ts";
import {
	lookAlikes,
	mainForms,
	parseChangeLog,
	parseNormalizeTagsArgs,
	runNormalizeTags,
	undoNormalizeTags,
} from "./normalize-tags.ts";

function setup() {
	const Entry = new FakeEntryModel([
		{ _id: "e1", kind: "tool", slug: "one", tags: ["agents", "rust"] },
		{ _id: "e2", kind: "tool", slug: "two", tags: ["mcp", "ai-agents"] },
		{
			_id: "e3",
			kind: "tool",
			slug: "three",
			tags: ["AI Agents", "ai-agent", "policy"],
		},
		{ _id: "e4", kind: "tool", slug: "four", tags: [] },
		{ _id: "e5", kind: "tool", slug: "five" },
	]);
	// The same stand-in serves the news: it only needs find and updateOne.
	const News = new FakeEntryModel([
		{ _id: "n1", kind: "news", slug: "n1", topics: ["policy", "openai"] },
		{ _id: "n2", kind: "news", slug: "n2", topics: ["ai-policy"] },
	]);
	const lines: string[] = [];
	const deps = {
		log: (line: string) => {
			lines.push(line);
		},
		models: { Entry, News },
	};
	const tagsOf = (id: string) => Entry.docs.find((doc) => doc._id === id)?.tags;
	const topicsOf = (id: string) =>
		News.docs.find((doc) => doc._id === id)?.topics;
	return { deps, Entry, lines, News, tagsOf, topicsOf };
}

describe("runNormalizeTags", () => {
	test("only reports unless it is told to apply", async () => {
		const { deps, Entry, lines, News } = setup();
		const before = structuredClone([Entry.docs, News.docs]);
		expect(await runNormalizeTags(deps)).toEqual({
			entries: 0,
			news: 0,
			left: 3,
		});
		expect([Entry.docs, News.docs]).toEqual(before);
		const report = lines.join("\n");
		expect(report).toContain("2 of 3 entries and 1 of 2 news");
		expect(report).toContain("agents, rust -> ai-agents, rust");
		expect(report).toContain("--write would change 3 rows");
	});

	test("writes main forms once each, and a second run changes nothing", async () => {
		const { deps, Entry, News, tagsOf, topicsOf } = setup();
		expect(await runNormalizeTags(deps, { write: true })).toEqual({
			entries: 2,
			news: 1,
			left: 0,
		});
		expect(tagsOf("e1")).toEqual(["ai-agents", "rust"]);
		expect(tagsOf("e2")).toEqual(["mcp", "ai-agents"]);
		// "policy" is about AI only in the news.
		expect(tagsOf("e3")).toEqual(["ai-agents", "policy"]);
		expect(tagsOf("e4")).toEqual([]);
		expect(tagsOf("e5")).toBeUndefined();
		expect(topicsOf("n1")).toEqual(["ai-policy", "openai"]);

		const after = structuredClone([Entry.docs, News.docs]);
		expect(await runNormalizeTags(deps, { write: true })).toEqual({
			entries: 0,
			news: 0,
			left: 0,
		});
		expect([Entry.docs, News.docs]).toEqual(after);
	});

	test("--limit bounds a run and the next run goes on", async () => {
		const { deps, tagsOf, topicsOf } = setup();
		const first = await runNormalizeTags(deps, { write: true, limit: 2 });
		expect(first).toEqual({ entries: 1, news: 1, left: 1 });
		expect(topicsOf("n1")).toEqual(["ai-policy", "openai"]);
		expect(tagsOf("e3")).toEqual(["AI Agents", "ai-agent", "policy"]);
		const second = await runNormalizeTags(deps, { write: true, limit: 2 });
		expect(second).toEqual({ entries: 1, news: 0, left: 0 });
		expect(tagsOf("e3")).toEqual(["ai-agents", "policy"]);
	});

	test("never overwrites a row that was edited after it was read", async () => {
		const { deps, Entry, tagsOf } = setup();
		const update = Entry.updateOne.bind(Entry);
		Entry.updateOne = (filter, change) => {
			for (const doc of Entry.docs) {
				if (doc._id === "e1") {
					doc.tags = ["edited"];
				}
			}
			return update(filter, change);
		};
		expect(await runNormalizeTags(deps, { write: true })).toEqual({
			entries: 1,
			news: 1,
			left: 1,
		});
		expect(tagsOf("e1")).toEqual(["edited"]);
	});

	test("every written row is logged with its id, before and after", async () => {
		const { deps, Entry, lines } = setup();
		const update = Entry.updateOne.bind(Entry);
		// e2 is edited before its write: it is not changed, so it has no line.
		Entry.updateOne = (filter, change) => {
			for (const doc of Entry.docs) {
				if (doc._id === "e3") {
					doc.tags = ["edited"];
				}
			}
			return update(filter, change);
		};
		await runNormalizeTags(deps, { write: true });
		const changed = lines.filter((line) => line.includes("-> ["));
		expect(changed).toEqual([
			'normalize-tags: changed topics of n1: ["policy","openai"] -> ["ai-policy","openai"]',
			'normalize-tags: changed tags of e1: ["agents","rust"] -> ["ai-agents","rust"]',
		]);
	});
});

describe("undoNormalizeTags", () => {
	test("the output of a write puts every row back, but no later edit", async () => {
		const { deps, Entry, lines, News, tagsOf, topicsOf } = setup();
		const before = structuredClone([Entry.docs, News.docs]);
		await runNormalizeTags(deps, { write: true });
		const written = lines.join("\n");
		const after = structuredClone([Entry.docs, News.docs]);

		// Without --write it only counts.
		expect(await undoNormalizeTags(deps, written)).toEqual({
			found: 3,
			undone: 0,
		});
		expect([Entry.docs, News.docs]).toEqual(after);

		expect(await undoNormalizeTags(deps, written, true)).toEqual({
			found: 3,
			undone: 3,
		});
		expect([Entry.docs, News.docs]).toEqual(before);

		await runNormalizeTags(deps, { write: true });
		for (const doc of Entry.docs) {
			if (doc._id === "e1") {
				doc.tags = ["edited"];
			}
		}
		expect(await undoNormalizeTags(deps, written, true)).toEqual({
			found: 3,
			undone: 2,
		});
		expect(tagsOf("e1")).toEqual(["edited"]);
		expect(topicsOf("n1")).toEqual(["policy", "openai"]);
	});

	test("reads tags with brackets and arrows, and skips other lines", () => {
		const change =
			'normalize-tags: changed tags of e9: ["a -> [b]","C"] -> ["a-b","c"]';
		expect(parseChangeLog(`start\r\n${change}\r\npeak memory: 90 MB`)).toEqual([
			{
				field: "tags",
				id: "e9",
				before: ["a-b", "c"],
				after: ["a -> [b]", "C"],
			},
		]);
	});
});

test("a tag with no main form stays, and long lists are not cut", () => {
	expect(mainForms(["日本語", "agents"], canonicalTag)).toEqual([
		"日本語",
		"ai-agents",
	]);
	const many = Array.from({ length: 12 }, (_, index) => `tag-${index}x`);
	expect(mainForms(many, canonicalTag)).toEqual(many);
});

test("tags that look alike are named, not merged", () => {
	expect(
		lookAlikes([["transformers", "rust"], ["transformer"], ["rust"]])
	).toEqual(["transformer / transformers"]);
});

test("the flags: a dry run is the default", () => {
	expect(parseNormalizeTagsArgs([])).toEqual({});
	expect(parseNormalizeTagsArgs(["--dry-run"])).toEqual({});
	expect(parseNormalizeTagsArgs(["--limit", "20", "--write"])).toEqual({
		write: true,
		limit: 20,
	});
	expect(() => parseNormalizeTagsArgs(["--limit", "0"])).toThrow(
		"--limit needs a positive whole number"
	);
	expect(() => parseNormalizeTagsArgs(["--write", "--dry-run"])).toThrow();
	expect(parseNormalizeTagsArgs(["--undo", "tags.log", "--write"])).toEqual({
		undo: "tags.log",
		write: true,
	});
	expect(() => parseNormalizeTagsArgs(["--undo", "--write"])).toThrow(
		"--undo needs the file"
	);
	expect(() =>
		parseNormalizeTagsArgs(["--undo", "tags.log", "--limit", "5"])
	).toThrow("without --limit");
	expect(() => parseNormalizeTagsArgs(["--force"])).toThrow(
		"Unknown flag for normalize-tags: --force"
	);
});
