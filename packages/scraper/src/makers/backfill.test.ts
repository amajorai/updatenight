import { describe, expect, test } from "bun:test";
import { FakeEntries, type fakeBrands } from "../outlets/fake-outlets.ts";
import { linkEntryMakers } from "./backfill.ts";
import {
	idOf,
	sweepSetup as setup,
	publishedTool as tool,
} from "./fake-makers.ts";

const brandOf = (Entry: FakeEntries, name: string) =>
	Entry.one({ name })?.brandId;

describe("linkEntryMakers", () => {
	test("links every tool, groups a maker's tools and counts what it did", async () => {
		const { Brand, Entry, lines, run } = setup(
			[
				tool({
					name: "one",
					repoUrl: "https://github.com/acme/one",
					homepageUrl: "https://one.dev",
				}),
				tool({
					name: "two",
					repoUrl: "https://github.com/acme/two",
					homepageUrl: "https://two.dev",
				}),
				tool({
					name: "Kibo UI",
					homepageUrl: "https://kibo-ui.com",
					kind: "component-library",
				}),
				tool({
					name: "Cursor",
					homepageUrl: "https://cursor.com?ref=updatenight",
				}),
				tool({ name: "pkg", homepageUrl: "https://npmjs.com/package/pkg" }),
				tool({ name: "app", homepageUrl: "https://apps.apple.com/app/id1" }),
				tool({ name: "sub", homepageUrl: "https://reddit.com/r/x" }),
			],
			[{ name: "Cursor", slug: "cursor", website: "https://cursor.com" }]
		);
		const result = await run();
		expect(result).toEqual({
			created: 2,
			errors: 0,
			linked: 4,
			matched: 1,
			reasons: { platform: 1, store: 1, upload: 1 },
			skipped: 0,
			tools: 7,
			unlinked: 3,
			unmarked: 0,
		});
		const acme = Brand.one({ slug: "acme" });
		expect(brandOf(Entry, "one")).toBe(acme?._id as string);
		expect(brandOf(Entry, "two")).toBe(acme?._id as string);
		expect(Brand.one({ _id: brandOf(Entry, "Kibo UI") })?.name).toBe("Kibo UI");
		expect(brandOf(Entry, "Cursor")).toBe(
			Brand.one({ slug: "cursor" })?._id as string
		);
		expect(brandOf(Entry, "pkg")).toBeUndefined();
		expect(lines.at(-1)).toBe(
			"makers: 7 tools without a maker, 4 linked to 3 makers (2 new, 1 existing publishers), 0 makers of drafts only left for later, 3 without a maker in their addresses (1 upload, 1 store, 1 platform), 0 news outlets now tool makers, 0 errors"
		);
	});

	test("leaves components, archived tools and tools with a maker alone", async () => {
		const { Brand, Entry, run } = setup([
			tool({ name: "c", kind: "component", repoUrl: "https://github.com/a/c" }),
			tool({
				name: "z",
				status: "archived",
				repoUrl: "https://github.com/a/z",
			}),
			tool({ name: "k", brandId: "brand9", repoUrl: "https://github.com/a/k" }),
			tool({ name: "p", repoUrl: "https://github.com/a/p" }),
		]);
		const result = await run();
		expect(result).toMatchObject({ linked: 1, tools: 1 });
		expect(Entry.one({ name: "c" })?.brandId).toBeUndefined();
		expect(Entry.one({ name: "z" })?.brandId).toBeUndefined();
		expect(Entry.one({ name: "k" })?.brandId).toBe("brand9");
		expect(Brand.docs).toHaveLength(1);
	});

	test("makes a maker only for published tools; drafts join one that exists", async () => {
		const { Brand, Entry, lines, run } = setup(
			[
				tool({
					name: "d1",
					status: "draft",
					repoUrl: "https://github.com/d/1",
				}),
				tool({
					name: "d2",
					status: "draft",
					repoUrl: "https://github.com/d/2",
				}),
				tool({
					name: "m1",
					status: "draft",
					repoUrl: "https://github.com/m/1",
				}),
				tool({ name: "m2", repoUrl: "https://github.com/m/2" }),
				tool({
					name: "blocks",
					status: "draft",
					homepageUrl: "https://ui.pace.dev",
				}),
				tool({ name: "Pace", homepageUrl: "https://pace.dev" }),
				tool({
					name: "s",
					status: "draft",
					repoUrl: "https://github.com/supabase/s",
				}),
			],
			[{ name: "Supabase", slug: "supabase", website: "https://supabase.com" }]
		);
		const result = await run();
		expect(result).toMatchObject({
			created: 2,
			linked: 5,
			matched: 1,
			skipped: 1,
			tools: 7,
		});
		// A maker with a published tool takes its drafts along.
		expect(brandOf(Entry, "m1")).toBe(brandOf(Entry, "m2"));
		// A draft of a site joins the site's maker made in the same run.
		expect(brandOf(Entry, "blocks")).toBe(brandOf(Entry, "Pace"));
		expect(brandOf(Entry, "s")).toBe(
			Brand.one({ slug: "supabase" })?._id as string
		);
		// Drafts alone make no public profile with nothing on it.
		expect(brandOf(Entry, "d1")).toBeUndefined();
		expect(Brand.one({ slug: "d" })).toBeUndefined();
		expect(lines.at(-1)).toContain("1 makers of drafts only left for later");
	});

	test("a group of drafts gets its maker in a later run once a tool is published", async () => {
		const { Brand, Entry, run } = setup([
			tool({ name: "d1", status: "draft", repoUrl: "https://github.com/d/1" }),
			tool({ name: "d2", status: "draft", repoUrl: "https://github.com/d/2" }),
		]);
		expect(await run()).toMatchObject({ linked: 0, skipped: 1 });
		await Entry.updateOne({ name: "d1" }, { $set: { status: "published" } });
		expect(await run()).toMatchObject({ created: 1, linked: 2, skipped: 0 });
		expect(brandOf(Entry, "d2")).toBe(Brand.one({ slug: "d" })?._id as string);
	});

	test("linking a tool leaves its updatedAt as it was", async () => {
		const updatedAt = new Date("2025-01-01T00:00:00.000Z");
		const { Entry, run } = setup([
			tool({ name: "one", repoUrl: "https://github.com/acme/one", updatedAt }),
		]);
		expect(await run()).toMatchObject({ linked: 1 });
		expect(Entry.one({ name: "one" })?.brandId).toBeDefined();
		expect(Entry.one({ name: "one" })?.updatedAt).toEqual(updatedAt);
	});

	test("the name most tools give their maker wins; none, and it is the handle or host", async () => {
		const { Brand, run } = setup([
			tool({
				name: "Browser Use",
				repoUrl: "https://github.com/browser-use/a",
			}),
			tool({
				name: "browser-use",
				repoUrl: "https://github.com/browser-use/b",
			}),
			tool({
				name: "Browser Use",
				repoUrl: "https://github.com/browser-use/c",
			}),
			tool({ name: "LLM", homepageUrl: "https://bbycroft.net/llm" }),
		]);
		await run();
		expect(Brand.one({ slug: "browser-use" })?.name).toBe("Browser Use");
		expect(Brand.one({ website: "https://bbycroft.net" })?.name).toBe(
			"bbycroft.net"
		);
	});

	test("a site and its subdomain that are both new become one maker, made once", async () => {
		const { Brand, Entry, run } = setup([
			tool({ name: "PaceUI blocks", homepageUrl: "https://ui.paceui.com" }),
			tool({ name: "PaceUI", homepageUrl: "https://paceui.com" }),
		]);
		const result = await run();
		expect(Brand.docs).toHaveLength(1);
		expect(brandOf(Entry, "PaceUI blocks")).toBe(brandOf(Entry, "PaceUI"));
		expect(result).toMatchObject({ created: 1, linked: 2, matched: 0 });
	});

	test("a limit takes the oldest tools first", async () => {
		const { Entry, run } = setup([
			tool({ name: "a", repoUrl: "https://github.com/a/a" }),
			tool({ name: "b", repoUrl: "https://github.com/b/b" }),
		]);
		expect(await run(1)).toMatchObject({ linked: 1, tools: 1 });
		expect(Entry.one({ name: "a" })?.brandId).toBeDefined();
		expect(Entry.one({ name: "b" })?.brandId).toBeUndefined();
	});

	test("a dry run counts like the real run and writes nothing", async () => {
		const tools = [
			tool({ name: "one", repoUrl: "https://github.com/acme/one" }),
			tool({ name: "two", repoUrl: "https://github.com/acme/two" }),
			tool({ name: "news", repoUrl: "https://github.com/writer/x" }),
		];
		const brands = [
			{
				createdFrom: "news",
				name: "Writer",
				outletKey: "github.com/writer",
				slug: "writer",
			},
		];
		const dry = setup(tools, brands, true);
		const counted = await dry.run();
		expect(dry.Brand.docs).toHaveLength(1);
		expect(dry.Brand.updates).toEqual([]);
		expect(dry.Entry.docs.every((doc) => doc.brandId === undefined)).toBe(true);
		const real = setup(tools, brands);
		expect(await real.run()).toEqual(counted);
		expect(counted).toMatchObject({ created: 1, linked: 3, matched: 1 });
		expect(real.Brand.one({ slug: "writer" })?.createdFrom).toBeUndefined();
	});

	test("is safe to run twice: the second run changes nothing", async () => {
		const { Brand, Entry, run } = setup([
			tool({ name: "one", repoUrl: "https://github.com/acme/one" }),
			tool({ name: "pkg", homepageUrl: "https://npmjs.com/package/pkg" }),
		]);
		await run();
		const brands = structuredClone(Brand.docs);
		const entries = structuredClone(Entry.docs);
		const again = await run();
		expect(again).toMatchObject({
			created: 0,
			linked: 0,
			tools: 1,
			unlinked: 1,
		});
		expect(Brand.docs).toEqual(brands);
		expect(Entry.docs).toEqual(entries);
	});

	describe("a news outlet whose address makes tools", () => {
		const writer = {
			createdFrom: "news",
			name: "Writer",
			outletKey: "github.com/writer",
			slug: "writer",
		};

		test("a draft joins it and the news mark stays; once the draft is published, the next run takes it off", async () => {
			const { Brand, Entry, run } = setup(
				[
					tool({
						name: "d",
						status: "draft",
						repoUrl: "https://github.com/writer/d",
					}),
				],
				[writer]
			);
			expect(await run()).toMatchObject({ linked: 1, matched: 1 });
			expect(brandOf(Entry, "d")).toBe(idOf(Brand, "writer"));
			expect(Brand.one({ slug: "writer" })?.createdFrom).toBe("news");
			expect(Brand.updates).toEqual([]);
			await Entry.updateOne({ name: "d" }, { $set: { status: "published" } });
			expect(await run()).toMatchObject({ linked: 0, tools: 0, unmarked: 1 });
			expect(Brand.one({ slug: "writer" })?.createdFrom).toBeUndefined();
		});

		test("a group of a draft and a published tool takes the news mark off", async () => {
			const { Brand, Entry, run } = setup(
				[
					tool({
						name: "d",
						status: "draft",
						repoUrl: "https://github.com/writer/d",
					}),
					tool({ name: "p", repoUrl: "https://github.com/writer/p" }),
				],
				[writer]
			);
			expect(await run()).toMatchObject({ linked: 2, matched: 1 });
			expect(brandOf(Entry, "d")).toBe(idOf(Brand, "writer"));
			expect(Brand.one({ slug: "writer" })?.createdFrom).toBeUndefined();
		});
	});

	describe("the news outlets that are tool makers now (the end of a sweep)", () => {
		/** A news outlet with this id. */
		const outlet = (id: string, name: string) => ({
			_id: id,
			createdFrom: "news",
			name,
			slug: name.toLowerCase(),
		});
		/** A published tool linked to the brand `id` already. */
		const toolOf = (id: string) => tool({ name: `tool of ${id}`, brandId: id });
		const fresh = tool({ name: "new", repoUrl: "https://github.com/acme/new" });
		const markOf = (Brand: ReturnType<typeof fakeBrands>, slug: string) =>
			Brand.one({ slug })?.createdFrom;

		/** A dry sweep of Writer's published tool, on a dry or a live book. */
		async function drySweep(bookDryRun: boolean) {
			const swept = setup(
				[toolOf("w1")],
				[outlet("w1", "Writer")],
				true,
				bookDryRun
			);
			expect(await swept.run()).toMatchObject({
				errors: 0,
				linked: 0,
				unmarked: 1,
			});
			expect(swept.Brand.updates).toEqual([]);
			expect(markOf(swept.Brand, "writer")).toBe("news");
			expect(swept.lines).toContain(
				"maker (dry run): Writer now makes tools (a tool published)"
			);
			return swept;
		}

		test("a dry sweep counts the mark it would take off and writes no brand", async () => {
			await drySweep(true);
		});

		test("a dry sweep on a live book writes no brand and leaves the book as it was", async () => {
			const { books } = await drySweep(false);
			// A live book may be shared with the rest of a run.
			expect((await books[0]?.index())?.get("w1")?.createdFrom).toBe("news");
		});

		test("one brand whose write fails keeps its mark; the others lose theirs and the sweep's result comes back", async () => {
			const { books, Brand, Entry, lines, run } = setup(
				[toolOf("w1"), toolOf("p1"), toolOf("r1"), fresh],
				[outlet("w1", "Writer"), outlet("p1", "Paper"), outlet("r1", "Press")]
			);
			const write = Brand.updateOne.bind(Brand);
			Brand.updateOne = (filter, update, options) =>
				filter._id === "p1"
					? Promise.reject(new Error("write refused"))
					: write(filter, update, options);
			expect(await run()).toMatchObject({
				created: 1,
				errors: 1,
				linked: 1,
				unmarked: 2,
			});
			expect(brandOf(Entry, "new")).toBe(idOf(Brand, "acme"));
			expect(markOf(Brand, "writer")).toBeUndefined();
			expect(markOf(Brand, "press")).toBeUndefined();
			expect(markOf(Brand, "paper")).toBe("news");
			expect((await books[0]?.index())?.get("p1")?.createdFrom).toBe("news");
			expect(lines).toContain(
				"makers: paper keeps its news mark, the write failed: write refused"
			);
			expect(lines.at(-1)).toContain(
				"2 news outlets now tool makers, 1 errors"
			);
		});

		test("a failed read of the published tools counts as an error and the sweep's result still comes back", async () => {
			const { Entry, lines, run } = setup([fresh]);
			Entry.distinct = () => Promise.reject(new Error("database gone"));
			expect(await run()).toMatchObject({
				created: 1,
				errors: 1,
				linked: 1,
				unmarked: 0,
			});
			expect(brandOf(Entry, "new")).toBeDefined();
			expect(lines).toContain(
				"makers: the news marks were not checked: database gone"
			);
			expect(lines.at(-1)).toContain("1 linked to 1 makers");
		});
	});

	test("a maker that fails counts as an error and the others still link", async () => {
		const Entry = new FakeEntries([
			tool({ name: "a", repoUrl: "https://github.com/a/a" }),
			tool({ name: "b", repoUrl: "https://github.com/b/b" }),
		]);
		const lines: string[] = [];
		const result = await linkEntryMakers({
			Entry,
			log: (line) => lines.push(line),
			makers: {
				brandIdFor: () => Promise.resolve(undefined),
				knownMaker: () => Promise.resolve(null),
				makerFor: (ref) =>
					ref.key === "github.com/a"
						? Promise.reject(new Error("no free slug"))
						: Promise.resolve({ brandId: "brand1", created: true, slug: "b" }),
				toolMakers: () => Promise.resolve({ errors: 0, unmarked: 0 }),
			},
		});
		expect(result).toMatchObject({ errors: 1, linked: 1 });
		expect(lines).toContain("makers: github.com/a failed: no free slug");
		expect(Entry.one({ name: "b" })?.brandId).toBe("brand1");
	});
});
