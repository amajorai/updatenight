import { describe, expect, test } from "bun:test";
import {
	runEntryDates,
	runEntryLinks,
	withoutOwnRef,
} from "./entry-repairs.ts";
import { type Doc, FakeCollection } from "./fake-store.ts";

const CREATED = new Date("2026-09-24T15:07:00.000Z");
const PUBLISHED = new Date("2026-10-01T00:00:00.000Z");

function entries(...docs: Doc[]) {
	const Entry = new FakeCollection("entry");
	const ids = docs.map((doc, index) =>
		Entry.seed({
			createdAt: CREATED,
			kind: "tool",
			slug: `tool-${index}`,
			status: "published",
			...doc,
		})
	);
	const lines: string[] = [];
	return { Entry, ids, lines, log: (line: string) => lines.push(line) };
}

describe("entry-dates", () => {
	const rows = () =>
		entries({}, { publishedAt: PUBLISHED }, { status: "draft" });

	test("only reports without --write", async () => {
		const { Entry, lines, log } = rows();
		expect(await runEntryDates(Entry, {}, log)).toEqual({
			errors: 0,
			found: 1,
			repaired: 0,
		});
		expect(Entry.updates).toEqual([]);
		expect(lines[0]).toBe(
			`entry-dates (dry run): tool/tool-0 {"publishedAt":null} -> {"publishedAt":"${CREATED.toISOString()}"}`
		);
	});

	test("--write gives the date of creation, once, to published entries", async () => {
		const { Entry, ids, log } = rows();
		expect(await runEntryDates(Entry, { write: true }, log)).toMatchObject({
			found: 1,
			repaired: 1,
		});
		expect(Entry.byId(ids[0])?.publishedAt).toEqual(CREATED);
		expect(Entry.byId(ids[1])?.publishedAt).toEqual(PUBLISHED);
		expect(Entry.byId(ids[2])).not.toHaveProperty("publishedAt");
		expect(await runEntryDates(Entry, { write: true }, log)).toMatchObject({
			found: 0,
		});
	});
});

describe("entry-links", () => {
	test("takes out only our own ref", () => {
		for (const [link, clean] of [
			["https://a.dev?ref=updatenight", "https://a.dev"],
			["https://a.dev/x?ref=updatenight#top", "https://a.dev/x#top"],
			["https://a.dev/?ref=updatenight&b=1", "https://a.dev/?b=1"],
			["https://a.dev/?a=1&ref=updatenight&b=1", "https://a.dev/?a=1&b=1"],
			["https://a.dev/?a=1&ref=updatenight", "https://a.dev/?a=1"],
			["https://a.dev/?ref=updatenights", "https://a.dev/?ref=updatenights"],
			["https://a.dev/?ref=other", "https://a.dev/?ref=other"],
			["https://a.dev/?xref=updatenight", "https://a.dev/?xref=updatenight"],
		] as const) {
			expect(withoutOwnRef(link)).toBe(clean);
		}
	});

	const rows = () =>
		entries(
			{
				docsUrl: "https://a.dev/docs?ref=updatenight",
				homepageUrl: "https://a.dev?ref=updatenight",
				repoUrl: "https://github.com/a/a",
			},
			{ homepageUrl: "https://b.dev?ref=other" },
			{ homepageUrl: "https://c.dev?ref=updatenight" }
		);

	test("only reports without --write", async () => {
		const { Entry, lines, log } = rows();
		expect(await runEntryLinks(Entry, {}, log)).toEqual({
			errors: 0,
			found: 2,
			repaired: 0,
		});
		expect(Entry.updates).toEqual([]);
		expect(lines).toHaveLength(3);
	});

	test("--write repairs up to --limit and leaves the other links", async () => {
		const { Entry, ids, log } = rows();
		expect(
			await runEntryLinks(Entry, { limit: 1, write: true }, log)
		).toMatchObject({ found: 2, repaired: 1 });
		expect(Entry.byId(ids[0])).toMatchObject({
			docsUrl: "https://a.dev/docs",
			homepageUrl: "https://a.dev",
			repoUrl: "https://github.com/a/a",
		});
		expect(Entry.updates).toHaveLength(1);
		expect(await runEntryLinks(Entry, { write: true }, log)).toMatchObject({
			found: 1,
			repaired: 1,
		});
		expect(Entry.byId(ids[1])?.homepageUrl).toBe("https://b.dev?ref=other");
	});
});
