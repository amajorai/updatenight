import { describe, expect, test } from "bun:test";
import type { Doc } from "../bulk/fake-store.ts";
import { linkNewsOutlets } from "./backfill.ts";
import { FakeNews, fakeBrands, fakeNet } from "./fake-outlets.ts";
import { createOutletLinker, type OutletLinker } from "./outlet-link.ts";
import { createPublisherBook } from "./publisher-book.ts";

function story(sourceUrl: string, sourceName: string, fields: Doc = {}): Doc {
	return { sourceName, sourceUrl, status: "published", ...fields };
}

function setup(stories: Doc[], brands: Doc[] = [], dryRun = false) {
	const Brand = fakeBrands(brands);
	const News = new FakeNews(stories);
	const lines: string[] = [];
	const log = (line: string) => lines.push(line);
	const outlets = createOutletLinker({
		book: createPublisherBook(Brand, { dryRun }),
		log,
	});
	const run = () => linkNewsOutlets({ log, News, outlets }, { dryRun });
	return { Brand, lines, News, outlets, run };
}

const brandOf = (News: FakeNews, url: string) =>
	News.one({ sourceUrl: url })?.brandId;

describe("linkNewsOutlets", () => {
	test("links every story, groups an outlet's stories and counts what it did", async () => {
		const { Brand, News, run } = setup(
			[
				story("https://theverge.com/a", "The Verge"),
				story("https://theverge.com/b", "Verge"),
				story("https://theverge.com/c", "The Verge"),
				story("https://cursor.com/blog/x", "Cursor"),
				story("https://x.com/i/status/1", "Someone on X"),
				story("not a url", "Nobody"),
			],
			[{ name: "Cursor", slug: "cursor", website: "https://cursor.com" }]
		);
		const result = await run();
		expect(result).toEqual({
			created: 1,
			errors: 0,
			linked: 4,
			matched: 1,
			stories: 6,
			unlinked: 2,
		});
		// The name most stories give wins.
		const verge = Brand.one({ outletKey: "theverge.com" });
		expect(verge?.name).toBe("The Verge");
		for (const url of [
			"https://theverge.com/a",
			"https://theverge.com/b",
			"https://theverge.com/c",
		]) {
			expect(brandOf(News, url)).toBe(verge?._id as string);
		}
		expect(brandOf(News, "https://cursor.com/blog/x")).toBe(
			Brand.one({ slug: "cursor" })?._id as string
		);
		expect(brandOf(News, "https://x.com/i/status/1")).toBeUndefined();
	});

	test("a tie of names goes to the oldest story", async () => {
		const { Brand, run } = setup([
			story("https://acme.dev/1", "Acme Blog"),
			story("https://acme.dev/2", "Acme"),
		]);
		await run();
		expect(Brand.one({ outletKey: "acme.dev" })?.name).toBe("Acme Blog");
	});

	test("a site and its blog that are both new become one outlet, made once", async () => {
		const { Brand, News, run } = setup([
			story("https://blog.acme.dev/1", "Acme Blog"),
			story("https://acme.dev/2", "Acme"),
		]);
		const result = await run();
		expect(Brand.docs).toHaveLength(1);
		expect(brandOf(News, "https://blog.acme.dev/1")).toBe(
			brandOf(News, "https://acme.dev/2")
		);
		expect(result).toMatchObject({ created: 1, linked: 2, matched: 0 });
	});

	test("shared hosts stay apart", async () => {
		const { Brand, run } = setup([
			story("https://alice.substack.com/p/1", "Alice"),
			story("https://bob.substack.com/p/1", "Bob"),
			story("https://qwenlm.github.io/blog/x", "Qwen"),
		]);
		await run();
		expect(Brand.docs.map((doc) => doc.outletKey).sort()).toEqual([
			"alice.substack.com",
			"bob.substack.com",
			"qwenlm.github.io",
		]);
	});

	test("safe to run twice: the second run changes nothing", async () => {
		const { Brand, News, run } = setup([
			story("https://theverge.com/a", "The Verge"),
			story("https://x.com/i/status/1", "Someone"),
		]);
		await run();
		const brands = structuredClone(Brand.docs);
		const news = structuredClone(News.docs);
		const second = await run();
		expect(second).toEqual({
			created: 0,
			errors: 0,
			linked: 0,
			matched: 0,
			stories: 1,
			unlinked: 1,
		});
		expect(Brand.docs).toEqual(brands);
		expect(News.docs).toEqual(news);
	});

	test("leaves a story that got an outlet meanwhile alone", async () => {
		const { News, outlets } = setup([
			story("https://theverge.com/a", "The Verge"),
		]);
		const racing: OutletLinker = {
			...outlets,
			outletFor: async (ref, name) => {
				const outlet = await outlets.outletFor(ref, name);
				// The admin form linked the story while the sweep looked it up.
				await News.updateOne(
					{ sourceUrl: "https://theverge.com/a" },
					{ $set: { brandId: "brand-admin" } }
				);
				return outlet;
			},
		};
		await linkNewsOutlets({ log: () => undefined, News, outlets: racing });
		expect(brandOf(News, "https://theverge.com/a")).toBe("brand-admin");
	});

	test("a dry run counts like the real run and writes nothing", async () => {
		const stories = [
			story("https://blog.acme.dev/1", "Acme Blog"),
			story("https://acme.dev/2", "Acme"),
			story("https://cursor.com/a", "Cursor"),
			story("https://x.com/i/status/1", "Someone"),
		];
		const brands = [
			{ name: "Cursor", slug: "cursor", website: "https://cursor.com" },
		];
		const dry = setup(stories, brands, true);
		const dryResult = await dry.run();
		expect(dry.Brand.docs).toHaveLength(1);
		expect(dry.News.docs.every((doc) => doc.brandId === undefined)).toBe(true);
		expect(dry.lines.at(-1)).toStartWith("outlets (dry run): 4 stories");
		const real = await setup(stories, brands).run();
		expect(dryResult).toEqual(real);
	});

	test("linking a story leaves its updatedAt as it was", async () => {
		const updatedAt = new Date("2025-01-01T00:00:00.000Z");
		const { News, run } = setup([
			story("https://one.dev/a", "One", { updatedAt }),
		]);
		expect(await run()).toMatchObject({ linked: 1 });
		expect(brandOf(News, "https://one.dev/a")).toBeDefined();
		expect(News.one({ sourceUrl: "https://one.dev/a" })?.updatedAt).toEqual(
			updatedAt
		);
	});

	test("a limit takes the oldest stories first", async () => {
		const { News, Brand } = setup([
			story("https://one.dev/a", "One"),
			story("https://two.dev/a", "Two"),
		]);
		const outlets = createOutletLinker({
			book: createPublisherBook(Brand),
			log: () => undefined,
		});
		const result = await linkNewsOutlets(
			{ log: () => undefined, News, outlets },
			{ limit: 1 }
		);
		expect(result.stories).toBe(1);
		expect(Brand.docs.map((doc) => doc.outletKey)).toEqual(["one.dev"]);
	});

	test("an outlet that fails is counted and the rest still links", async () => {
		const { News, outlets } = setup([
			story("https://broken.dev/a", "Broken"),
			story("https://fine.dev/a", "Fine"),
		]);
		const lines: string[] = [];
		const failing: OutletLinker = {
			...outlets,
			outletFor: (ref, name) =>
				ref.key === "broken.dev"
					? Promise.reject(new Error("write failed"))
					: outlets.outletFor(ref, name),
		};
		const result = await linkNewsOutlets({
			log: (line) => lines.push(line),
			News,
			outlets: failing,
		});
		expect(result).toMatchObject({ errors: 1, linked: 1 });
		expect(lines).toContain("outlets: broken.dev failed: write failed");
		expect(brandOf(News, "https://fine.dev/a")).toBeDefined();
	});

	test("a lookup that throws leaves the story without an outlet", async () => {
		const { News, outlets } = setup([story("https://fine.dev/a", "Fine")]);
		const throwing: OutletLinker = {
			...outlets,
			refFor: () => Promise.reject(new Error("dns")),
		};
		const result = await linkNewsOutlets({
			log: () => undefined,
			News,
			outlets: throwing,
		});
		expect(result).toMatchObject({ linked: 0, unlinked: 1 });
	});

	test("the name YouTube gives a channel beats the names of its stories", async () => {
		const video = (id: string) => `https://youtube.com/watch?v=${id}`;
		const oembed = (id: string) =>
			`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(video(id))}`;
		const answer = JSON.stringify({
			author_name: "Fireship",
			author_url: "https://www.youtube.com/@Fireship",
		});
		const Brand = fakeBrands();
		const News = new FakeNews([
			story(video("a"), "YouTube"),
			story(video("b"), "YouTube"),
		]);
		const net = fakeNet({ [oembed("a")]: answer, [oembed("b")]: answer });
		const outlets = createOutletLinker({
			book: createPublisherBook(Brand),
			log: () => undefined,
			net,
		});
		await linkNewsOutlets({ log: () => undefined, News, outlets });
		expect(Brand.docs).toHaveLength(1);
		expect(Brand.docs[0]).toMatchObject({
			name: "Fireship",
			outletKey: "youtube.com/@fireship",
			slug: "fireship",
		});
	});
});
