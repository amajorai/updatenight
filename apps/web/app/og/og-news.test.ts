import { describe, expect, test } from "bun:test";
import { fakeFetch } from "@/src/testing/fake-fetch";
import { GET } from "./news/[id]/route";
import { newsCardFields } from "./og-news";

const ID = "6750aa11bb22cc33dd44ee55";
const { answer, calls } = fakeFetch({ serverUrl: "https://api.example.test" });

const story = {
	category: "launch",
	media: [
		{ kind: "video" as const, poster: "https://cdn.test/still.webp", url: "v" },
	],
	outlet: { name: "The Verge" },
	postedAt: "2026-11-29T09:30:00.000Z",
	sourceName: "theverge.com",
	title: "OpenAI ships a faster model",
};

function get(id: string) {
	return GET(new Request(`https://app.test/og/news/${id}`), {
		params: Promise.resolve({ id }),
	});
}

describe("newsCardFields", () => {
	test("category label, outlet, date and first picture from the story", () => {
		expect(newsCardFields(story)).toEqual({
			category: "Launches",
			date: "29 Nov 2026",
			imageUrl: "https://cdn.test/still.webp",
			source: "The Verge",
			title: "OpenAI ships a faster model",
		});
	});

	test("no outlet, no category, no date: only what the story has", () => {
		expect(
			newsCardFields({
				category: "other",
				image: "https://cdn.test/a.png",
				postedAt: "not a date",
				sourceName: "example.com",
				title: "A story",
			})
		).toEqual({
			category: undefined,
			date: undefined,
			imageUrl: "https://cdn.test/a.png",
			source: "example.com",
			title: "A story",
		});
	});
});

describe("GET /og/news/[id]", () => {
	test("draws the story as a PNG", async () => {
		answer(() => Response.json(story));
		const res = await get(ID);
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toBe("image/png");
		const bytes = new Uint8Array(await res.arrayBuffer());
		// The PNG signature.
		expect([...bytes.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
		// The picture is on a host that is not ours, so it is never fetched.
		expect(calls.map((call) => call.url)).toEqual([
			`https://api.example.test/api/news/${ID}`,
		]);
	});

	test("an id that is not a story id never reaches the API", async () => {
		answer(() => Response.json(story));
		await expect(get("../users")).rejects.toThrow();
		expect(calls).toEqual([]);
	});

	test("a story the API does not have is a 404", async () => {
		answer(() => new Response("{}", { status: 404 }));
		await expect(get(ID)).rejects.toThrow();
	});
});
