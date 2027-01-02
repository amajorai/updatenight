import { describe, expect, test } from "bun:test";
import { RefusedError } from "./sponsor-checkout";
import { searchTools } from "./tool-search";

const BASE = "https://api.example.test";
const TOOL_ID = "a".repeat(24);

function answering(answer: Response) {
	const calls: { init?: RequestInit; url: string }[] = [];
	return {
		calls,
		fetcher: (url: string, init?: RequestInit) => {
			calls.push({ init, url });
			return Promise.resolve(answer);
		},
	};
}

describe("the search of the tool field", () => {
	test("asks only for the kind the place is for", async () => {
		const { calls, fetcher } = answering(
			Response.json({
				items: [
					{ entryId: TOOL_ID, name: "Vector", tagline: "Search for agents" },
					{
						componentLibrarySlug: "example-ui",
						entryId: "b".repeat(24),
						name: "Button",
						tagline: "A button",
					},
					{ name: "Without an id" },
				],
			})
		);
		expect(
			await searchTools({ base: BASE, fetcher, kind: "mcp", q: "vec" })
		).toEqual([
			{ detail: "Search for agents", id: TOOL_ID, name: "Vector" },
			{ detail: "example-ui", id: "b".repeat(24), name: "Button" },
		]);
		expect(calls[0]?.url).toBe(`${BASE}/api/search`);
		expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
			kind: "mcp",
			limit: 8,
			q: "vec",
		});
	});

	test("asks for every kind where the place is not for one", async () => {
		const { calls, fetcher } = answering(Response.json({ items: [] }));
		expect(
			await searchTools({ base: BASE, fetcher, kind: null, q: "vec" })
		).toEqual([]);
		expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
			limit: 8,
			q: "vec",
		});
	});

	test("passes on the words about its limit, and no other error text", async () => {
		const search = (answer: Response) =>
			searchTools({
				base: BASE,
				fetcher: answering(answer).fetcher,
				kind: null,
				q: "vec",
			}).catch((error: unknown) => error);

		const limited = await search(
			Response.json({ error: "Too many searches." }, { status: 429 })
		);
		expect(limited).toBeInstanceOf(RefusedError);
		expect((limited as Error).message).toBe("Too many searches.");

		const broken = await search(
			Response.json({ error: "E11000 duplicate key" }, { status: 500 })
		);
		expect((broken as Error).message).toBe(
			"Search is not working right now. Try again in a moment."
		);
	});
});
