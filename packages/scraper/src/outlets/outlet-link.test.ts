import { describe, expect, test } from "bun:test";
import type { Doc } from "../bulk/fake-store.ts";
import { fakeBrands, fakeNet } from "./fake-outlets.ts";
import { createOutletLinker, type OutletLinkDeps } from "./outlet-link.ts";
import { createPublisherBook } from "./publisher-book.ts";

const OLD = new Date("2024-01-01T00:00:00.000Z");
const NEW = new Date("2025-01-01T00:00:00.000Z");

function setup(
	seed: Doc[] = [],
	extra: Pick<OutletLinkDeps, "net"> = {},
	dryRun = false
) {
	const Brand = fakeBrands(seed);
	const lines: string[] = [];
	const linker = createOutletLinker({
		book: createPublisherBook(Brand, { dryRun }),
		log: (line) => lines.push(line),
		...extra,
	});
	return { Brand, lines, linker };
}

describe("createOutletLinker: existing publishers", () => {
	test("finds a publisher by its outletKey first", async () => {
		const { Brand, linker } = setup([
			{ name: "TechCrunch", outletKey: "techcrunch.com", slug: "techcrunch" },
			{ name: "Other", slug: "other", website: "https://techcrunch.com" },
		]);
		const id = await linker.brandIdFor(
			"https://techcrunch.com/a",
			"TechCrunch"
		);
		expect(id).toBe(Brand.one({ slug: "techcrunch" })?._id as string);
		expect(Brand.docs).toHaveLength(2);
	});

	test("finds a tool maker by its website and makes it the outlet of that address", async () => {
		const { Brand, linker } = setup([
			{ name: "Cursor", slug: "cursor", website: "https://cursor.com" },
		]);
		const outlet = await linker.outletFor(
			{ host: "cursor.com", key: "cursor.com", platform: "site" },
			"Cursor Blog"
		);
		expect(outlet).toEqual({
			brandId: Brand.one({ slug: "cursor" })?._id as string,
			created: false,
			slug: "cursor",
		});
		expect(Brand.one({ slug: "cursor" })?.outletKey).toBe("cursor.com");
		expect(Brand.docs).toHaveLength(1);
	});

	test("finds a publisher by the GitHub owner of its logo", async () => {
		const { Brand, linker } = setup([
			{
				logo: "https://github.com/cline.png",
				name: "Cline",
				slug: "cline-bot",
			},
		]);
		const id = await linker.brandIdFor(
			"https://github.com/cline/cline/releases/tag/v3",
			"GitHub (cline/cline)"
		);
		expect(id).toBe(Brand.one({ slug: "cline-bot" })?._id as string);
		expect(Brand.one({ slug: "cline-bot" })?.outletKey).toBe(
			"github.com/cline"
		);
	});

	test("files a blog under the site above it", async () => {
		const { Brand, linker } = setup([
			{
				name: "Cloudflare",
				slug: "cloudflare",
				website: "https://www.cloudflare.com/",
			},
		]);
		const id = await linker.brandIdFor(
			"https://blog.cloudflare.com/post",
			"The Cloudflare Blog"
		);
		expect(id).toBe(Brand.one({ slug: "cloudflare" })?._id as string);
		expect(Brand.one({ slug: "cloudflare" })?.outletKey).toBe("cloudflare.com");
	});

	test("of several publishers with one website, the verified, then claimed, then oldest one", async () => {
		const { Brand, linker } = setup([
			{
				createdAt: OLD,
				name: "Old",
				slug: "old-one",
				website: "https://acme.dev",
			},
			{
				createdAt: NEW,
				name: "Claimed",
				orgId: "org1",
				slug: "claimed",
				website: "https://acme.dev",
			},
			{
				createdAt: NEW,
				name: "Verified",
				slug: "verified",
				verified: true,
				website: "acme.dev",
			},
		]);
		const id = await linker.brandIdFor("https://acme.dev/news", "Acme");
		expect(id).toBe(Brand.one({ slug: "verified" })?._id as string);
	});

	test("a tool maker never takes the stories of the platform it sits on", async () => {
		const { Brand, linker } = setup([
			{ name: "Qwen", slug: "qwen", website: "https://huggingface.co/Qwen" },
			{
				name: "Microsoft Research",
				slug: "msr",
				website: "https://microsoft.com/en-us/research",
			},
			{ name: "X", slug: "x", website: "https://x.com" },
		]);
		const nvidia = await linker.brandIdFor(
			"https://huggingface.co/blog/nvidia/autofa",
			"NVIDIA (Hugging Face blog)"
		);
		const qwen = await linker.brandIdFor(
			"https://huggingface.co/Qwen/Qwen3",
			"Qwen"
		);
		const ms = await linker.brandIdFor(
			"https://microsoft.com/en-us/security/blog/x",
			"Microsoft"
		);
		const post = await linker.brandIdFor("https://x.com/i/status/1", "X");
		expect(qwen).toBe(Brand.one({ slug: "qwen" })?._id as string);
		expect(Brand.one({ _id: nvidia })).toMatchObject({
			name: "NVIDIA",
			slug: "nvidia",
		});
		expect(Brand.one({ _id: ms })).toMatchObject({
			outletKey: "microsoft.com",
			slug: "microsoft",
		});
		expect(post).toBeUndefined();
	});
});

describe("createOutletLinker: existing publishers by name", () => {
	test("a site its stories call by a publisher's exact name joins it", async () => {
		const { Brand, linker } = setup([
			{
				name: "Mistral AI",
				slug: "mistral-ai",
				website: "https://docs.mistral.ai",
			},
			{ name: "Black Forest Labs", slug: "black-forest-labs" },
		]);
		const mistral = await linker.brandIdFor(
			"https://mistral.ai/news/x",
			"Mistral AI"
		);
		const bfl = await linker.brandIdFor(
			"https://bfl.ai/blog/x",
			"Black Forest Labs"
		);
		expect(mistral).toBe(Brand.one({ slug: "mistral-ai" })?._id as string);
		expect(bfl).toBe(Brand.one({ slug: "black-forest-labs" })?._id as string);
		expect(Brand.one({ slug: "mistral-ai" })?.outletKey).toBe("mistral.ai");
		expect(Brand.docs).toHaveLength(2);
	});

	test("a second site of that name joins it too, for this run", async () => {
		const { Brand, linker } = setup([
			{ name: "Meta", slug: "meta", website: "https://llama.meta.com/" },
		]);
		const site = await linker.brandIdFor("https://meta.com/blog/x", "Meta");
		const sub = await linker.brandIdFor(
			"https://ai.meta.com/blog/x",
			"Meta AI"
		);
		const other = await linker.brandIdFor("https://meta.ai/x", "Meta");
		expect(new Set([site, sub, other])).toEqual(
			new Set([Brand.one({ slug: "meta" })?._id as string])
		);
		expect(Brand.one({ slug: "meta" })?.outletKey).toBe("meta.com");
	});

	test("a name that is not the site's never takes its stories", async () => {
		const { Brand, linker } = setup([
			{ name: "GitHub", slug: "github", website: "https://github.com" },
			{ name: "Forbes", outletKey: "forbes.com", slug: "forbes" },
		]);
		const redis = await linker.brandIdFor("https://redis.io/blog/x", "GitHub");
		const context = await linker.brandIdFor("https://context.ai/x", "Forbes");
		expect(Brand.one({ _id: redis })).toMatchObject({
			name: "redis.io",
			outletKey: "redis.io",
		});
		expect(Brand.one({ _id: context })?.outletKey).toBe("context.ai");
		expect(Brand.docs).toHaveLength(4);
	});

	test("never for an account, nor for a publisher that is an account's outlet", async () => {
		const { Brand, linker } = setup([
			{ name: "OpenAI", slug: "openai", website: "https://openai.com" },
			{
				name: "Windsurf",
				outletKey: "youtube.com/@windsurf",
				slug: "windsurf",
			},
		]);
		const x = await linker.brandIdFor(
			"https://x.com/OpenAI/status/1",
			"OpenAI"
		);
		const site = await linker.brandIdFor(
			"https://windsurf.com/blog",
			"Windsurf"
		);
		expect(Brand.one({ _id: x })?.outletKey).toBe("x.com/openai");
		expect(Brand.one({ _id: site })).toMatchObject({
			outletKey: "windsurf.com",
			slug: "windsurf-com",
		});
	});

	test("two new sites of one name at once make one profile", async () => {
		const { Brand, linker } = setup();
		const [a, b] = await Promise.all([
			linker.brandIdFor("https://businessinsider.in/a", "Business Insider"),
			linker.brandIdFor("https://businessinsider.com/b", "Business Insider"),
		]);
		expect(a).toBeDefined();
		expect(b).toBe(a as string);
		expect(Brand.docs).toHaveLength(1);
	});
});

describe("createOutletLinker: new outlets", () => {
	test("makes a profile from the story and the platform", async () => {
		const net = fakeNet({
			"https://api.fxtwitter.com/nutlope": JSON.stringify({
				user: { description: "Building things.", name: "Hassan El Mghari" },
			}),
		});
		const { Brand, lines, linker } = setup([], { net });
		const id = await linker.brandIdFor(
			"https://x.com/nutlope/status/1",
			"Hassan (@nutlope) on X"
		);
		expect(Brand.one({ _id: id })).toMatchObject({
			createdFrom: "news",
			description: "Building things.",
			logo: "https://www.google.com/s2/favicons?domain=x.com&sz=128",
			name: "Hassan El Mghari",
			outletKey: "x.com/nutlope",
			slug: "nutlope",
			website: "https://x.com/nutlope",
		});
		expect(lines).toEqual([
			"outlet: Hassan El Mghari (x.com/nutlope) at /publishers/nutlope",
		]);
	});

	test("a site without a lookup gets its story's name and site icon", async () => {
		const { Brand, linker } = setup();
		const id = await linker.brandIdFor(
			"https://www.theverge.com/a",
			"The Verge"
		);
		expect(Brand.one({ _id: id })).toMatchObject({
			logo: "https://www.google.com/s2/favicons?domain=theverge.com&sz=128",
			name: "The Verge",
			outletKey: "theverge.com",
			slug: "the-verge",
			website: "https://theverge.com",
		});
	});

	test("a failed lookup still makes the profile", async () => {
		const { Brand, linker } = setup([], { net: fakeNet({}, { fail: true }) });
		const id = await linker.brandIdFor(
			"https://x.com/OpenAI/status/1",
			"OpenAI"
		);
		expect(Brand.one({ _id: id })).toMatchObject({
			logo: "https://www.google.com/s2/favicons?domain=x.com&sz=128",
			name: "OpenAI",
			slug: "openai",
		});
	});

	test("takes the next slug when one is taken, also by a brand made after the load", async () => {
		const { Brand, linker } = setup([
			{ name: "OpenAI", slug: "openai", website: "https://openai.com" },
		]);
		await linker.outletFor(
			{ host: "example.com", key: "example.com", platform: "site" },
			"Seed"
		);
		// Made by someone else after the linker read the brands.
		Brand.seed({ name: "OpenAI on X", slug: "openai-x" });
		const id = await linker.brandIdFor(
			"https://x.com/OpenAI/status/1",
			"OpenAI"
		);
		expect(Brand.one({ _id: id })?.slug).toBe("x-com-openai");
	});

	test("numbers the slug when every candidate is taken", async () => {
		const { Brand, linker } = setup([
			{ name: "A", slug: "the-verge" },
			{ name: "B", slug: "theverge-com" },
		]);
		const id = await linker.brandIdFor("https://theverge.com/a", "The Verge");
		expect(Brand.one({ _id: id })?.slug).toBe("the-verge-2");
	});

	test("two stories of one new outlet at once make one profile", async () => {
		const { Brand, linker } = setup();
		const [a, b] = await Promise.all([
			linker.brandIdFor("https://theverge.com/a", "The Verge"),
			linker.brandIdFor("https://theverge.com/b", "The Verge"),
		]);
		expect(a).toBeDefined();
		expect(b).toBe(a as string);
		expect(Brand.docs).toHaveLength(1);
	});

	test("an outlet another process made first is reused, not made twice", async () => {
		const { Brand, linker } = setup();
		await linker.outletFor(
			{ host: "example.com", key: "example.com", platform: "site" },
			"Seed"
		);
		const theirs = Brand.seed({
			name: "The Verge",
			outletKey: "theverge.com",
			slug: "verge",
		});
		const id = await linker.brandIdFor("https://theverge.com/a", "The Verge");
		expect(id).toBe(theirs);
		expect(Brand.docs).toHaveLength(2);
	});

	test("a dry run writes nothing and counts a would-be outlet once", async () => {
		const { Brand, linker } = setup(
			[{ name: "Cursor", slug: "cursor", website: "https://cursor.com" }],
			{},
			true
		);
		const site = {
			host: "theverge.com",
			key: "theverge.com",
			platform: "site",
		} as const;
		expect(await linker.outletFor(site, "The Verge")).toEqual({
			created: true,
			slug: "the-verge",
		});
		expect(await linker.outletFor(site, "The Verge")).toEqual({
			created: false,
			slug: "the-verge",
		});
		const cursor = await linker.outletFor(
			{ host: "cursor.com", key: "cursor.com", platform: "site" },
			"Cursor"
		);
		expect(cursor.created).toBe(false);
		expect(Brand.docs).toHaveLength(1);
		expect(Brand.one({ slug: "cursor" })?.outletKey).toBeUndefined();
		expect(Brand.updates).toEqual([]);
	});
});

describe("createOutletLinker: failures", () => {
	test("an address without an outlet answers nothing", async () => {
		const { Brand, linker } = setup();
		expect(await linker.brandIdFor("not a url", "Someone")).toBeUndefined();
		expect(
			await linker.brandIdFor("https://youtube.com/watch?v=1", "YouTube")
		).toBeUndefined();
		expect(Brand.docs).toEqual([]);
	});

	test("a database error never throws out of brandIdFor", async () => {
		const Brand = fakeBrands();
		Brand.create = () => Promise.reject(new Error("connection lost"));
		const lines: string[] = [];
		const linker = createOutletLinker({
			book: createPublisherBook(Brand),
			log: (line) => lines.push(line),
		});
		expect(
			await linker.brandIdFor("https://theverge.com/a", "The Verge")
		).toBeUndefined();
		expect(lines).toEqual([
			"outlet: none for https://theverge.com/a: connection lost",
		]);
	});

	test("brands that cannot be read never throw out of brandIdFor", async () => {
		const Brand = fakeBrands();
		Brand.find = () => {
			throw new Error("no database");
		};
		const linker = createOutletLinker({
			book: createPublisherBook(Brand),
			log: () => undefined,
		});
		expect(
			await linker.brandIdFor("https://theverge.com/a", "The Verge")
		).toBeUndefined();
	});
});
