import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { fakeQuery } from "@updatenight/db/testing/fake-query";

// How the agent finds an entry by name, by words and by meaning. The
// database and the search by meaning are stubbed.

interface Row {
	_id: string;
	kind: string;
	name: string;
	slug: string;
	status: string;
	tagline: string;
}
interface Filter {
	_id?: { $in: string[] };
	$text?: { $search: string };
	kind?: string | { $ne: string };
	name?: RegExp | { $options: string; $regex: string };
	status: string;
}

const row = (name: string, kind = "tool", tagline = ""): Row => ({
	_id: name,
	kind,
	name,
	slug: name.toLowerCase().replaceAll(" ", "-"),
	status: "published",
	tagline,
});

let rows: Row[] = [];
let textDown = false;
const textSearches: string[] = [];

function hasName(entry: Row, name: Filter["name"]): boolean {
	if (!name || name instanceof RegExp) {
		return !name || name.test(entry.name);
	}
	return new RegExp(name.$regex, name.$options).test(entry.name);
}

function matches(entry: Row, filter: Filter): boolean {
	const { $text: words, _id: ids, kind, name, status } = filter;
	const text = `${entry.name} ${entry.tagline}`.toLowerCase();
	return (
		entry.status === status &&
		(!ids || ids.$in.includes(entry._id)) &&
		(typeof kind !== "string" || entry.kind === kind) &&
		(typeof kind !== "object" || entry.kind !== kind.$ne) &&
		hasName(entry, name) &&
		(!words || words.$search.split(" ").some((word) => text.includes(word)))
	);
}

const find = mock((filter: Filter) => {
	if (filter.$text) {
		textSearches.push(filter.$text.$search);
	}
	return fakeQuery<Row[]>(({ limit }) =>
		filter.$text && textDown
			? Promise.reject(new Error("index is being built"))
			: rows.filter((entry) => matches(entry, filter)).slice(0, limit)
	);
});

let nearest: string[] = [];
const semanticSearch = mock((_query: string, { kind }: { kind: string }) =>
	Promise.resolve(
		nearest.flatMap((id, place) => {
			const entry = rows.find(({ _id }) => _id === id);
			return entry?.kind === kind
				? [{ entryId: id, kind, score: 1 - place / 10 }]
				: [];
		})
	)
);

mock.module("@updatenight/db", () => ({
	connectMongo: () => Promise.resolve(),
	Entry: { find },
	hasEntryVectors: () => Promise.resolve(true),
}));
mock.module("@updatenight/ai", () => ({ semanticSearch }));

const env = savedEnv("GOOGLE_GENERATIVE_AI_API_KEY", "POSTGRES_URL");
process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-key";
process.env.POSTGRES_URL = "postgres://localhost/test";
afterAll(() => env.restore());

const { lookUpCatalog, NO_SUCH_NAME } = await import("./agent-read-tools.ts");
const { resetPublishedNames } = await import("./agent-catalog-search.ts");

const namesFor = async (input: Parameters<typeof lookUpCatalog>[0]) =>
	(await lookUpCatalog(input)).results.map(({ name }) => name);

beforeEach(() => {
	resetPublishedNames();
	rows = [
		row("Vector Atlas", "tool", "A database for embeddings"),
		row("Mail Forge", "tool", "Build and send newsletters"),
		row("Letter Box", "component-library", "Parts for a mail client"),
		row("Mail Input", "component", "A field for an address"),
		row("Mail Card", "component", "A card with a message"),
	];
	nearest = [];
	textDown = false;
	textSearches.length = 0;
	semanticSearch.mockClear();
});

describe("the agent's directory search", () => {
	it("finds a name with a typo or other spacing, without a note", async () => {
		for (const query of ["vectoratlas", "Vectr Atlas"]) {
			const found = await lookUpCatalog({ query });
			expect(found.results[0]).toMatchObject({
				name: "Vector Atlas",
				path: "/tools/vector-atlas",
			});
			expect(found.note).toBeUndefined();
		}
	});

	it("finds by meaning what shares no word with the question", async () => {
		nearest = ["Mail Forge"];
		const found = await lookUpCatalog({ query: "campaign composer" });
		expect(found.results.map(({ name }) => name)).toEqual(["Mail Forge"]);
		expect(found.note).toBe(NO_SUCH_NAME);
	});

	it("does not let components bury tools and libraries", async () => {
		nearest = ["Mail Input", "Mail Card", "Mail Forge", "Letter Box"];
		const found = await namesFor({ query: "mail" });
		expect(found.slice(0, 2)).toEqual(["Mail Forge", "Letter Box"]);
		expect(found).toContain("Mail Input");
	});

	it("gives only the kind that was asked for", async () => {
		nearest = ["Mail Input", "Mail Forge"];
		expect(await namesFor({ kind: "component", query: "mail" })).toEqual([
			"Mail Input",
			"Mail Card",
		]);
	});

	it("searches the other wordings too", async () => {
		expect(
			await namesFor({
				alternatives: ["newsletters"],
				query: "campaign composer",
			})
		).toEqual(["Mail Forge"]);
	});

	it("leaves the filling words out of the word search", async () => {
		await lookUpCatalog({ query: "best tool for embeddings" });
		expect(new Set(textSearches)).toEqual(new Set(["embeddings"]));
	});

	it("asks for the meaning of the words once before the other kinds", async () => {
		let asked = 0;
		semanticSearch.mockImplementationOnce(async () => {
			await Promise.resolve();
			asked = semanticSearch.mock.calls.length;
			return [];
		});
		await lookUpCatalog({ query: "mail" });
		expect(asked).toBe(1);
		expect(semanticSearch).toHaveBeenCalledTimes(5);
	});

	it("never shows an entry that is not published", async () => {
		rows.push({ ...row("Mail Draft"), status: "draft" });
		nearest = ["Mail Draft"];
		expect(await namesFor({ query: "mail draft" })).not.toContain("Mail Draft");
	});

	it("still answers when the other searches are down", async () => {
		semanticSearch.mockImplementation(() =>
			Promise.reject(new Error("provider is down"))
		);
		textDown = true;
		expect(await namesFor({ query: "vectoratlas" })).toEqual(["Vector Atlas"]);
	});

	it("finds nothing for signs alone", async () => {
		expect(await lookUpCatalog({ query: "?!" })).toEqual({
			note: NO_SUCH_NAME,
			results: [],
		});
	});
});
