import { beforeEach, describe, expect, mock, test } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";

let rows: Record<string, unknown>[] = [];
let filters: unknown[] = [];
let broken = false;

mock.module("@updatenight/db", () => ({
	Entry: {
		distinct: async () => ["closed-ui"],
		find: (filter: unknown) => {
			filters.push(filter);
			return fakeQuery(() => {
				if (broken) {
					throw new Error("no database");
				}
				return rows;
			});
		},
	},
}));

const {
	indexableComponents,
	MIN_OWN_TEXT,
	pickIndexable,
	resetIndexableComponents,
} = await import("./indexable-components.ts");

const words = (name: string) =>
	`${name} ${"says what it does and when to use it. ".repeat(5)}`;

const full = (id: string) => ({
	_id: id,
	componentPreview: { url: `https://cdn.example.com/${id}.webp` },
	description: words(id),
	installSnippet: `npx shadcn add ${id}`,
});

const picked = (list: Parameters<typeof pickIndexable>[0]) =>
	[...pickIndexable(list)].toSorted();

beforeEach(() => {
	rows = [];
	filters = [];
	broken = false;
	resetIndexableComponents();
});

describe("a component search engines get", () => {
	test("has its own text, install command and preview", () => {
		expect(picked([full("a"), full("b")])).toEqual(["a", "b"]);
		expect(
			picked([
				{ ...full("text"), description: "A button." },
				{ ...full("code"), installSnippet: " " },
				{ ...full("code-2"), installSnippet: undefined },
				{ ...full("preview"), componentPreview: null },
				{ ...full("preview-2"), componentPreview: { url: "" } },
			])
		).toEqual([]);
	});

	test("does not share its text, whatever the case and spacing", () => {
		const text = words("Card");
		expect(
			picked([
				{ ...full("a"), description: text },
				{ ...full("b"), description: `  ${text.toUpperCase()}` },
				{ ...full("c"), description: text.replaceAll(" ", "\n") },
				full("d"),
			])
		).toEqual(["d"]);
	});

	test("does not share its picture, but a live demo is its own", () => {
		const shared = { url: "https://cdn.example.com/library.webp" };
		expect(
			picked([
				{ ...full("a"), componentPreview: shared },
				{ ...full("b"), componentPreview: shared },
				{ ...full("c"), componentPreview: { demoId: "marquee" } },
			])
		).toEqual(["c"]);
	});

	test("has a text of the shortest length or more", () => {
		const long = "x".repeat(MIN_OWN_TEXT);
		expect(
			picked([
				{ ...full("a"), description: long },
				{ ...full("b"), description: long.slice(1) },
			])
		).toEqual(["a"]);
	});
});

describe("the kept answer", () => {
	test("reads the components with an open page, once", async () => {
		rows = [full("a")];
		const [first, second] = await Promise.all([
			indexableComponents(),
			indexableComponents(),
		]);
		expect([...first]).toEqual(["a"]);
		expect(second).toBe(first);
		expect(await indexableComponents()).toBe(first);
		expect(filters).toEqual([
			{
				componentLibrarySlug: { $nin: [null, "", "closed-ui"] },
				componentSlug: { $nin: [null, ""] },
				kind: "component",
				status: "published",
			},
		]);
	});

	test("is read again for a component that was just published", async () => {
		rows = [full("a")];
		await indexableComponents();
		rows = [full("a"), full("b")];
		expect([...(await indexableComponents())]).toEqual(["a"]);
		expect([...(await indexableComponents({ fresh: true }))]).toEqual([
			"a",
			"b",
		]);
		expect([...(await indexableComponents())]).toEqual(["a", "b"]);
	});

	test("does not keep a read that failed", async () => {
		rows = [full("a")];
		broken = true;
		await expect(indexableComponents()).rejects.toThrow("no database");
		broken = false;
		expect([...(await indexableComponents())]).toEqual(["a"]);
	});
});
