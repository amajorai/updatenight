import { describe, expect, test } from "bun:test";
import { FakeEntries, fakeBrands } from "../outlets/fake-outlets.ts";
import { createPublisherBook } from "../outlets/publisher-book.ts";
import { idOf, makerSetup as setup } from "./fake-makers.ts";
import { createMakerLinker } from "./maker-link.ts";
import { MakerVotes } from "./maker-votes.ts";

describe("createMakerLinker: a product of an account is not the account", () => {
	/** Publishers the AI made for a repository, with its owner's avatar. */
	const PRODUCTS = [
		["Mole", "tw93"],
		["Ultracite", "haydenbleasel"],
		["roadmap.sh", "nilbuild"],
		["Mozilla Builders", "asg017"],
		["SmoothUI", "educlopez"],
		["Together AI", "nutlope"],
		["Aloa", "raroque"],
		["Major7 Apps", "wshobson"],
	] as const;

	test("a tool of the owner gets a maker named by the handle, not the product", async () => {
		const { Brand, makers } = setup(
			PRODUCTS.map(([name, handle]) => ({
				logo: `https://github.com/${handle}.png`,
				name,
				slug: name.toLowerCase().replace(/\W+/g, "-"),
			}))
		);
		for (const [name, handle] of PRODUCTS) {
			const id = await makers.brandIdFor({
				repoUrl: `https://github.com/${handle}/other-tool`,
				status: "published",
			});
			expect(Brand.one({ _id: id })?.name).toBe(handle);
			expect(Brand.one({ _id: id })?.name).not.toBe(name);
		}
	});

	test("an account's own publisher is still found by its avatar or website", async () => {
		const { Brand, makers } = setup([
			{
				logo: "https://github.com/withastro.png",
				name: "Astro",
				slug: "astro",
			},
			{
				logo: "https://github.com/run-llama.png",
				name: "LlamaIndex",
				slug: "llamaindex",
			},
			{ logo: "https://github.com/ruvnet.png", name: "rUv", slug: "ruv" },
			{
				logo: "https://github.com/mybigday.png",
				name: "BRICKS",
				slug: "bricks",
				website: "https://github.com/mybigday",
			},
		]);
		const cases = [
			["withastro", "astro"],
			["run-llama", "llamaindex"],
			["ruvnet", "ruv"],
			["mybigday", "bricks"],
		] as const;
		for (const [handle, slug] of cases) {
			expect(
				await makers.brandIdFor({
					repoUrl: `https://github.com/${handle}/tool`,
					status: "published",
				})
			).toBe(idOf(Brand, slug));
		}
		expect(Brand.docs).toHaveLength(4);
	});

	test("the votes of an owner's tools for one of its products make no maker of it", async () => {
		const Brand = fakeBrands([{ name: "Pagefy", slug: "pagefy" }]);
		const pagefy = idOf(Brand, "pagefy");
		const Entry = new FakeEntries([
			{
				brandId: pagefy,
				kind: "tool",
				repoUrl: "https://github.com/liquidslr/a",
			},
			{
				brandId: pagefy,
				kind: "tool",
				repoUrl: "https://github.com/liquidslr/b",
			},
		]);
		const linker = createMakerLinker({
			book: createPublisherBook(Brand),
			Entry,
			log: () => undefined,
		});
		const id = await linker.brandIdFor({
			repoUrl: "https://github.com/liquidslr/leetcode",
			status: "published",
		});
		expect(id).not.toBe(pagefy);
		expect(Brand.one({ _id: id })?.name).toBe("liquidslr");
	});
});

describe("createMakerLinker: tools that are not published", () => {
	test("a draft joins a maker that exists", async () => {
		const { Brand, makers } = setup([
			{ name: "Supabase", slug: "supabase", website: "https://supabase.com" },
		]);
		expect(
			await makers.brandIdFor({
				repoUrl: "https://github.com/supabase/cli",
				status: "draft",
			})
		).toBe(idOf(Brand, "supabase"));
	});

	test("a draft makes no maker, a published tool of the same owner does", async () => {
		const { Brand, makers } = setup();
		expect(
			await makers.brandIdFor({
				repoUrl: "https://github.com/acme/draft",
				status: "draft",
			})
		).toBeUndefined();
		expect(Brand.docs).toHaveLength(0);
		const made = await makers.brandIdFor({
			repoUrl: "https://github.com/acme/live",
			status: "published",
		});
		expect(Brand.one({ _id: made })?.slug).toBe("acme");
		expect(
			await makers.brandIdFor({
				repoUrl: "https://github.com/acme/draft",
				status: "draft",
			})
		).toBe(made);
	});

	test("a draft joins a news outlet and leaves its news mark; a published tool takes it off", async () => {
		const { Brand, lines, makers } = setup([
			{
				createdFrom: "news",
				name: "Writer",
				outletKey: "github.com/writer",
				slug: "writer",
			},
		]);
		const writer = idOf(Brand, "writer");
		expect(
			await makers.brandIdFor({
				repoUrl: "https://github.com/writer/draft",
				status: "draft",
			})
		).toBe(writer);
		expect(Brand.one({ slug: "writer" })?.createdFrom).toBe("news");
		expect(Brand.updates).toEqual([]);
		expect(
			await makers.brandIdFor({
				repoUrl: "https://github.com/writer/live",
				status: "published",
			})
		).toBe(writer);
		expect(Brand.one({ slug: "writer" })?.createdFrom).toBeUndefined();
		expect(lines).toEqual([
			"maker: Writer now makes tools (github.com/writer)",
		]);
	});

	test("toolMakers takes the mark off the news outlets it is given, once", async () => {
		const { Brand, makers } = setup([
			{ createdFrom: "news", name: "Writer", slug: "writer" },
			{ createdFrom: "news", name: "Paper", slug: "paper" },
			{ name: "Acme", slug: "acme" },
		]);
		const ids = [idOf(Brand, "writer"), idOf(Brand, "acme"), "brand404"];
		expect(await makers.toolMakers(ids)).toEqual({ errors: 0, unmarked: 1 });
		expect(await makers.toolMakers(ids)).toEqual({ errors: 0, unmarked: 0 });
		expect(Brand.one({ slug: "writer" })?.createdFrom).toBeUndefined();
		expect(Brand.one({ slug: "paper" })?.createdFrom).toBe("news");
		expect(Brand.one({ slug: "acme" })?.createdFrom).toBeUndefined();
	});

	test("taking the news mark off leaves the brand's updatedAt as it was, through both doors", async () => {
		const updatedAt = new Date("2025-01-01T00:00:00.000Z");
		const { Brand, makers } = setup([
			{
				createdFrom: "news",
				name: "Writer",
				outletKey: "github.com/writer",
				slug: "writer",
				updatedAt,
			},
			{ createdFrom: "news", name: "Paper", slug: "paper", updatedAt },
		]);
		await makers.brandIdFor({
			repoUrl: "https://github.com/writer/live",
			status: "published",
		});
		// Writer through the tool that joined it, Paper through the end step.
		expect(await makers.toolMakers([idOf(Brand, "paper")])).toEqual({
			errors: 0,
			unmarked: 2,
		});
		for (const slug of ["writer", "paper"]) {
			expect(Brand.one({ slug })?.createdFrom).toBeUndefined();
			expect(Brand.one({ slug })?.updatedAt).toEqual(updatedAt);
		}
		// The fake stamps like the real model a write that does not keep it.
		await Brand.updateOne({ slug: "paper" }, { $set: { name: "Paper" } });
		expect(Brand.one({ slug: "paper" })?.updatedAt).not.toEqual(updatedAt);
	});
});

describe("createMakerLinker: claimed publishers", () => {
	test.each([
		["made by hand", {}],
		["made by the news linker", { createdFrom: "news" }],
	])("a matched publisher with an org or a verified mark, %s, is left unwritten", async (_, origin) => {
		const { Brand, makers } = setup([
			{
				...origin,
				logo: "https://github.com/acme.png",
				name: "Acme",
				slug: "acme",
				verified: true,
			},
			{
				...origin,
				name: "Beta",
				orgId: "org1",
				slug: "beta",
				website: "https://beta.dev",
			},
		]);
		const before = structuredClone(Brand.docs);
		expect(
			await makers.brandIdFor({
				repoUrl: "https://github.com/acme/tool",
				status: "published",
			})
		).toBe(idOf(Brand, "acme"));
		expect(
			await makers.brandIdFor({
				homepageUrl: "https://beta.dev/tool",
				status: "published",
			})
		).toBe(idOf(Brand, "beta"));
		expect(
			await makers.toolMakers([idOf(Brand, "acme"), idOf(Brand, "beta")])
		).toEqual({ errors: 0, unmarked: 0 });
		expect(Brand.updates).toEqual([]);
		expect(Brand.docs).toEqual(before);
	});
});

describe("MakerVotes", () => {
	test("more than half the votes win; a split has no winner", () => {
		const votes = new MakerVotes([
			{ brandId: "a", repoUrl: "https://github.com/one/x" },
			{ brandId: "a", repoUrl: "https://github.com/one/y" },
			{ brandId: "b", repoUrl: "https://github.com/one/z" },
			{ brandId: "a", repoUrl: "https://github.com/two/x" },
			{ brandId: "b", repoUrl: "https://github.com/two/y" },
			{ repoUrl: "https://github.com/three/x" },
		]);
		expect(votes.winner("github.com/one")).toBe("a");
		expect(votes.winner("github.com/two")).toBeUndefined();
		expect(votes.winner("github.com/three")).toBeUndefined();
	});
});
