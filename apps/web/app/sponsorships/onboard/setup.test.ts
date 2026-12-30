import { describe, expect, test } from "bun:test";
import { RefusedError } from "@/src/lib/sponsor-checkout";
import {
	loadSetup,
	type SetupLoad,
	type SponsorSetup,
	searchTools,
	toolHint,
	toolMissing,
} from "./setup";

const BASE = "https://api.example.test";
const TOOL = { id: "a".repeat(24), name: "Vector" };

function answering(answer: Response | Error) {
	const calls: { init?: RequestInit; url: string }[] = [];
	return {
		calls,
		fetcher: (url: string, init?: RequestInit) => {
			calls.push({ init, url });
			return answer instanceof Error
				? Promise.reject(answer)
				: Promise.resolve(answer);
		},
	};
}

describe("what the setup link is for", () => {
	test("is read with the token of the link", async () => {
		const setup = { slot: "starter", kind: "mcp", entry: null };
		const { calls, fetcher } = answering(Response.json(setup));
		expect(await loadSetup({ base: BASE, fetcher, token: "a b&c" })).toEqual({
			setup,
			state: "ready",
		});
		expect(calls[0]?.url).toBe(
			`${BASE}/api/sponsorships/onboard?token=a%20b%26c`
		);
	});

	test("tells a link nobody knows from an ended place and a failure", async () => {
		const answers: [Response | Error, SetupLoad["state"]][] = [
			[Response.json({ error: "Invalid token" }, { status: 404 }), "unknown"],
			[Response.json({ error: "It has ended." }, { status: 409 }), "ended"],
			// A server that does not have this address yet says nothing about
			// the link, so a sponsor who paid is not told it is invalid.
			[new Response("404 Not Found", { status: 404 }), "failed"],
			[Response.json({ error: "Broken" }, { status: 500 }), "failed"],
			[new Response("<html>", { status: 200 }), "failed"],
			[new TypeError("Failed to fetch"), "failed"],
		];
		for (const [answer, state] of answers) {
			const { fetcher } = answering(answer);
			const load = await loadSetup({ base: BASE, fetcher, token: "t" });
			expect(load.state).toBe(state);
		}
	});
});

describe("the search of the tool field", () => {
	test("asks only for the kind the place is for", async () => {
		const { calls, fetcher } = answering(
			Response.json({
				items: [
					{ entryId: TOOL.id, name: "Vector", tagline: "Search for agents" },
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
			{ detail: "Search for agents", id: TOOL.id, name: "Vector" },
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

describe("whether the form asks for a tool", () => {
	const place = (slot: string): SponsorSetup => ({
		entry: null,
		kind: null,
		slot,
	});

	test("only for a place that shows one, until it is picked or not listed", () => {
		expect(toolMissing(place("starter"), null, false)).toBe(true);
		expect(toolMissing(place("spotlight"), null, false)).toBe(true);
		expect(toolMissing(place("platinum"), null, false)).toBe(false);
		expect(toolMissing(place("starter"), TOOL, false)).toBe(false);
		expect(toolMissing(place("starter"), null, true)).toBe(false);
	});

	test("names the list the place is in", () => {
		expect(toolHint({ kind: "mcp" })).toContain("“MCP servers”");
		expect(toolHint({ kind: null })).toBe(
			"Type its name and pick it from the list."
		);
	});
});
