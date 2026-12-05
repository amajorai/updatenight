import { describe, expect, test } from "bun:test";
import { FakeEntries, fakeBrands } from "../outlets/fake-outlets.ts";
import { createOutletLinker } from "../outlets/outlet-link.ts";
import { createPublisherBook } from "../outlets/publisher-book.ts";
import { idOf, makerSetup as setup } from "./fake-makers.ts";
import { createMakerLinker } from "./maker-link.ts";

describe("createMakerLinker: existing publishers", () => {
	test("finds a publisher by the GitHub owner of its logo", async () => {
		const { Brand, makers } = setup([
			{
				logo: "https://github.com/cline.png",
				name: "Cline",
				slug: "cline-bot",
			},
		]);
		const id = await makers.brandIdFor({
			status: "published",
			homepageUrl: "https://cline.bot",
			name: "Cline",
			repoUrl: "https://github.com/cline/cline",
		});
		expect(id).toBe(idOf(Brand, "cline-bot"));
		// A tool maker is not made a news outlet.
		expect(Brand.one({ slug: "cline-bot" })?.outletKey).toBeUndefined();
		expect(Brand.docs).toHaveLength(1);
	});

	test("finds a publisher by its website, and by the site above a subdomain", async () => {
		const { Brand, makers } = setup([
			{
				name: "Cloudflare",
				slug: "cloudflare",
				website: "https://www.cloudflare.com/",
			},
		]);
		expect(
			await makers.brandIdFor({
				status: "published",
				homepageUrl: "https://search.ai.cloudflare.com",
			})
		).toBe(idOf(Brand, "cloudflare"));
	});

	test("finds a news outlet by its key, and it loses the news mark", async () => {
		const { Brand, lines, makers } = setup([
			{
				createdFrom: "news",
				name: "Aiden Bai",
				outletKey: "github.com/aidenybai",
				slug: "aidenybai",
			},
		]);
		const id = await makers.brandIdFor({
			status: "published",
			repoUrl: "https://github.com/aidenybai/react-scan",
		});
		expect(id).toBe(idOf(Brand, "aidenybai"));
		expect(Brand.one({ slug: "aidenybai" })?.createdFrom).toBeUndefined();
		expect(lines).toContain(
			"maker: Aiden Bai now makes tools (github.com/aidenybai)"
		);
	});

	test("finds the publisher most tools of the same owner already name", async () => {
		const { Brand } = setup([
			{ name: "Vercel", slug: "vercel", website: "https://vercel.com" },
			{ name: "Vercel Labs", slug: "vercel-labs-co" },
		]);
		const vercel = idOf(Brand, "vercel");
		const labs = idOf(Brand, "vercel-labs-co");
		const tools = new FakeEntries([
			{
				brandId: labs,
				kind: "tool",
				repoUrl: "https://github.com/vercel-labs/a",
			},
			{
				brandId: labs,
				kind: "tool",
				repoUrl: "https://github.com/vercel-labs/b",
			},
			{
				brandId: vercel,
				kind: "tool",
				repoUrl: "https://github.com/vercel-labs/c",
			},
			{ brandId: vercel, kind: "component", repoUrl: "https://github.com/x/y" },
		]);
		const linker = createMakerLinker({
			book: createPublisherBook(Brand),
			Entry: tools,
			log: () => undefined,
		});
		expect(
			await linker.brandIdFor({
				status: "published",
				repoUrl: "https://github.com/vercel-labs/d",
			})
		).toBe(labs);
		// A component's publisher is its library's, so it never votes.
		const made = await linker.brandIdFor({
			status: "published",
			repoUrl: "https://github.com/x/z",
		});
		expect(made).not.toBe(vercel);
	});

	test("finds a publisher whose slug is the handle of a code account", async () => {
		const { Brand, makers } = setup([
			{ name: "Supabase", slug: "supabase", website: "https://supabase.com" },
		]);
		expect(
			await makers.brandIdFor({
				status: "published",
				repoUrl: "https://github.com/supabase/cli",
			})
		).toBe(idOf(Brand, "supabase"));
	});

	test("never takes a publisher by handle that is another GitHub owner's", async () => {
		const { Brand, makers } = setup([
			{ logo: "https://github.com/other.png", name: "Bolt", slug: "bolt" },
		]);
		const id = await makers.brandIdFor({
			status: "published",
			repoUrl: "https://github.com/bolt/tool",
		});
		expect(id).not.toBe(idOf(Brand, "bolt"));
		expect(Brand.one({ _id: id })?.slug).toBe("bolt-github");
	});

	test("finds a site's publisher by the tool's name when it is plainly the site's", async () => {
		const { Brand, makers } = setup([{ name: "Kibo UI", slug: "kibo" }]);
		expect(
			await makers.brandIdFor({
				status: "published",
				homepageUrl: "https://kibo-ui.com",
				name: "Kibo UI",
			})
		).toBe(idOf(Brand, "kibo"));
	});
});

describe("createMakerLinker: new makers", () => {
	test("a GitHub owner gets a profile named by its handle, with its avatar", async () => {
		const { Brand, lines, makers } = setup();
		const id = await makers.brandIdFor({
			status: "published",
			homepageUrl: "https://nanochat.dev",
			name: "nanochat",
			repoUrl: "https://github.com/karpathy/nanochat",
		});
		expect(Brand.one({ _id: id })).toMatchObject({
			logo: "https://github.com/karpathy.png",
			name: "karpathy",
			slug: "karpathy",
			website: "https://github.com/karpathy",
		});
		const made = Brand.one({ _id: id }) ?? {};
		expect("createdFrom" in made).toBe(false);
		expect("outletKey" in made).toBe(false);
		expect(lines).toContain(
			"maker: karpathy (github.com/karpathy) at /publishers/karpathy"
		);
	});

	test("a site gets a profile named by the tool when it is the site's name", async () => {
		const { Brand, makers } = setup();
		const id = await makers.brandIdFor({
			status: "published",
			homepageUrl: "https://www.kibo-ui.com/docs",
			name: "Kibo UI",
		});
		expect(Brand.one({ _id: id })).toMatchObject({
			logo: "https://www.google.com/s2/favicons?domain=kibo-ui.com&sz=128",
			name: "Kibo UI",
			slug: "kibo-ui",
			website: "https://kibo-ui.com",
		});
		const other = await makers.brandIdFor({
			status: "published",
			homepageUrl: "https://bbycroft.net/llm",
			name: "LLM Visualization",
		});
		expect(Brand.one({ _id: other })?.name).toBe("bbycroft.net");
	});

	test("a slug that is taken gets the next one", async () => {
		const { Brand, makers } = setup([{ name: "Someone", slug: "kibo-ui" }]);
		const id = await makers.brandIdFor({
			status: "published",
			homepageUrl: "https://kibo-ui.com",
			name: "Kibo UI",
		});
		expect(Brand.one({ _id: id })?.slug).toBe("kibo-ui-com");
	});

	test("a maker another process made meanwhile is found by its slug, not made twice", async () => {
		const { book, Brand, makers } = setup([{ name: "First", slug: "first" }]);
		await book.index();
		// Written after the index was read, as resolveBrandId of the same run does.
		const theirs = Brand.seed({
			logo: "https://github.com/acme.png",
			name: "Acme",
			slug: "acme",
		});
		const other = Brand.seed({ name: "Beta Corp", slug: "beta" });
		expect(
			await makers.brandIdFor({
				status: "published",
				repoUrl: "https://github.com/acme/x",
			})
		).toBe(theirs);
		// A slug taken by someone else's publisher moves on to the next one.
		const beta = await makers.brandIdFor({
			status: "published",
			repoUrl: "https://github.com/beta/x",
		});
		expect(beta).not.toBe(other);
		expect(Brand.one({ _id: beta })?.slug).toBe("beta-github");
	});

	test("two tools of one new maker at once make it once", async () => {
		const { Brand, makers } = setup();
		const [a, b] = await Promise.all([
			makers.brandIdFor({
				status: "published",
				repoUrl: "https://github.com/acme/one",
			}),
			makers.brandIdFor({
				status: "published",
				repoUrl: "https://github.com/acme/two",
			}),
		]);
		expect(a).toBe(b);
		expect(Brand.docs).toHaveLength(1);
	});

	test("a maker made for a tool is the outlet a story of it finds, with one book", async () => {
		const { book, Brand, log, makers } = setup();
		const outlets = createOutletLinker({ book, log });
		const tool = await makers.brandIdFor({
			status: "published",
			repoUrl: "https://github.com/acme/one",
		});
		const story = await outlets.brandIdFor(
			"https://github.com/acme/one/releases/tag/v1",
			"GitHub (acme/one)"
		);
		expect(story).toBe(tool);
		expect(Brand.docs).toHaveLength(1);
	});

	test("a dry run writes nothing and finds what it would make", async () => {
		const { Brand, makers } = setup(
			[
				{
					createdFrom: "news",
					name: "Acme",
					slug: "acme",
					website: "https://acme.dev",
				},
			],
			[],
			true
		);
		const first = await makers.makerFor(
			{
				account: "new",
				host: "github.com",
				key: "github.com/new",
				platform: "github",
			},
			"new"
		);
		const again = await makers.makerFor(
			{
				account: "new",
				host: "github.com",
				key: "github.com/new",
				platform: "github",
			},
			"new"
		);
		expect(first).toEqual({ created: true, slug: "new" });
		expect(again).toEqual({ created: false, slug: "new" });
		await makers.brandIdFor({
			status: "published",
			homepageUrl: "https://acme.dev",
		});
		expect(Brand.docs).toHaveLength(1);
		expect(Brand.updates).toEqual([]);
		expect(Brand.one({ slug: "acme" })?.createdFrom).toBe("news");
	});
});

describe("createMakerLinker: failures", () => {
	test("an address that names no maker answers nothing and makes nothing", async () => {
		const { Brand, makers } = setup();
		expect(
			await makers.brandIdFor({
				status: "published",
				homepageUrl: "https://npmjs.com/package/x",
			})
		).toBeUndefined();
		expect(await makers.brandIdFor({ status: "published" })).toBeUndefined();
		expect(Brand.docs).toHaveLength(0);
	});

	test("a database error never throws", async () => {
		const { lines } = setup();
		const broken = createMakerLinker({
			book: createPublisherBook({
				find: () => {
					throw new Error("database gone");
				},
			}),
			log: (line) => lines.push(line),
		});
		expect(
			await broken.brandIdFor({
				status: "published",
				repoUrl: "https://github.com/acme/x",
			})
		).toBeUndefined();
		expect(lines).toContain(
			"maker: none for https://github.com/acme/x: database gone"
		);
	});

	test("votes that cannot be read leave the other rules working", async () => {
		const Brand = fakeBrands();
		const lines: string[] = [];
		const linker = createMakerLinker({
			book: createPublisherBook(Brand),
			Entry: {
				find: () => {
					throw new Error("entries gone");
				},
			},
			log: (line) => lines.push(line),
		});
		expect(
			await linker.brandIdFor({
				status: "published",
				repoUrl: "https://github.com/acme/x",
			})
		).toBeDefined();
		expect(lines).toContain("makers: no votes, entries gone");
	});
});
