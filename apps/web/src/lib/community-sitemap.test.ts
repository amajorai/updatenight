import { describe, expect, test } from "bun:test";
import { fakeFetch } from "@/src/testing/fake-fetch";
import { loadCommunitySitemap } from "./community-sitemap";

const { answer, calls } = fakeFetch({ serverUrl: "http://api.test" });

const DAY = "2027-01-01T00:00:00.000Z";
const LONG = "A project that says what it does in a whole sentence.";

const stack = (id: string, itemCount: number) => ({
	id,
	itemCount,
	updatedAt: DAY,
});
const project = (id: string, description: string) => ({
	createdAt: DAY,
	description,
	id,
});

const paths = async (open: string[]) =>
	(await loadCommunitySitemap(open)).map((item) => item.path);

describe("the community pages in the sitemap", () => {
	test("lists the stacks and projects that search engines may index", async () => {
		answer((url) => {
			if (url.includes("/api/stacks?before=")) {
				return Response.json({ community: [stack("older", 4)], known: [] });
			}
			if (url.includes("/api/stacks")) {
				return Response.json({
					community: [stack("full", 3), stack("thin", 2)],
					known: [stack("knownone", 1), stack("knownempty", 0)],
					nextBefore: DAY,
				});
			}
			const first = url.includes("page=1");
			return Response.json({
				items: first
					? [project("one", LONG), project("short", "Too short")]
					: [project("two", LONG)],
				limit: 30,
				page: first ? 1 : 2,
				total: 31,
			});
		});
		const items = await loadCommunitySitemap(["/stacks", "/projects"]);
		expect(items.map((item) => item.path)).toEqual([
			"/stacks/knownone",
			"/stacks/full",
			"/stacks/older",
			"/projects/one",
			"/projects/two",
		]);
		expect(items[0]?.lastmod).toBe(DAY);
	});

	test("asks for nothing while the sections are closed", async () => {
		answer(() => Response.json({}));
		expect(await paths(["/talent"])).toEqual([]);
		expect(calls).toHaveLength(0);
	});

	test("keeps the other list when one cannot be read", async () => {
		answer((url) =>
			url.includes("/api/stacks")
				? new Response("down", { status: 502 })
				: Response.json({
						items: [project("one", LONG)],
						limit: 30,
						page: 1,
						total: 1,
					})
		);
		expect(await paths(["/stacks", "/projects"])).toEqual(["/projects/one"]);
	});
});
