import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";

// The look outside the directory. No request leaves the test.
let listed: Record<string, string>[] = [];
mock.module("@updatenight/db", () => ({
	connectMongo: () => Promise.resolve(),
	Entry: { find: () => fakeQuery(() => listed) },
}));

const { searchWeb, WEB_UNREACHABLE } = await import("./agent-web-lookup.ts");

const realFetch = globalThis.fetch;
const ANSWERS: Record<string, unknown> = {
	"api.github.com": {
		items: [
			{
				description: "Mail parts",
				full_name: "acme/mailparts",
				html_url: "https://github.com/acme/mailparts",
				stargazers_count: 12,
			},
		],
	},
	"hn.algolia.com": {
		hits: [
			{ title: "Show HN: Mailparts", url: "https://mailparts.example/" },
			{ title: "Ask HN: no link", url: null },
			{ title: "Odd link", url: "javascript:alert(1)" },
		],
	},
	"registry.npmjs.org": {
		objects: [
			{
				package: {
					description: "Mail parts",
					links: { repository: "git+https://github.com/acme/mailparts.git" },
					name: "mailparts",
				},
			},
		],
	},
};
let down: string[] = [];
const asked: { headers: Headers; url: URL }[] = [];

beforeEach(() => {
	listed = [];
	down = [];
	asked.length = 0;
	globalThis.fetch = Object.assign(
		(input: string | URL | Request, init?: RequestInit) => {
			const url = new URL(String(input));
			asked.push({ headers: new Headers(init?.headers), url });
			return Promise.resolve(
				down.includes(url.hostname)
					? new Response("busy", { status: 503 })
					: Response.json(ANSWERS[url.hostname])
			);
		},
		{ preconnect: realFetch.preconnect }
	);
});
afterEach(() => {
	globalThis.fetch = realFetch;
});

describe("the search outside the directory", () => {
	it("joins the sources, each address once, without odd links", async () => {
		const found = await searchWeb({ query: "mail & parts" });
		expect("results" in found && found.results).toEqual([
			{
				description: "Mail parts",
				name: "acme/mailparts",
				source: "GitHub",
				stars: 12,
				url: "https://github.com/acme/mailparts",
			},
			{
				description: "",
				name: "Show HN: Mailparts",
				source: "Hacker News",
				url: "https://mailparts.example/",
			},
		]);
		// The words go along as one value, whatever signs they hold.
		expect(asked.map(({ url }) => url.searchParams.get("per_page"))).toEqual([
			"5",
			null,
			null,
		]);
		expect(asked[0]?.url.searchParams.get("q")).toBe("mail & parts");
	});

	it("names the page of a tool that the directory has", async () => {
		listed = [
			{
				homepageUrl: "https://mailparts.example",
				kind: "tool",
				slug: "mailparts",
			},
		];
		const found = await searchWeb({ query: "mailparts" });
		expect("results" in found && found.results[1]?.path).toBe(
			"/tools/mailparts"
		);
	});

	it("answers from the sources that are up, and says when none is", async () => {
		down = ["api.github.com", "registry.npmjs.org"];
		const found = await searchWeb({ query: "mailparts" });
		expect("results" in found && found.results).toHaveLength(1);

		down = Object.keys(ANSWERS);
		expect(await searchWeb({ query: "mailparts" })).toEqual({
			error: WEB_UNREACHABLE,
		});
	});
});
