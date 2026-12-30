import { describe, expect, it } from "bun:test";
import type {
	CreateDealInput,
	CreateDealOptions,
	CreateDealResult,
} from "@updatenight/db";
import {
	buildMerchants,
	contactInsert,
	type DealsStageDeps,
	type DealsStore,
	githubOwner,
	type MerchantBrandRow,
	type MerchantEntryRow,
	merchantHome,
	mergeAiAnswer,
	runDealContacts,
	runDeals,
	type ScrapedContact,
	type StoredCampaign,
} from "./deals.ts";
import type { DealAnswer } from "./deals-ai.ts";
import type { PoliteFetcher } from "./deals-fetch.ts";
import { detectDeal } from "./deals-rules.ts";

const CAMPAIGN: StoredCampaign = {
	_id: "65a000000000000000001212",
	slug: "12-12-2026",
	name: "12.12 2026",
	startsAt: new Date("2026-12-11T16:00:00.000Z"),
	endsAt: new Date("2026-12-12T16:00:00.000Z"),
	kinds: ["software", "shop"],
	status: "open",
};

const ACME_ENTRY: MerchantEntryRow = {
	_id: "65a0000000000000000000a1",
	name: "Acme",
	homepageUrl: "https://acme.dev/product?ref=x",
	pricing: "paid",
	categories: ["Developer Tools"],
	viewCount: 10,
	repoUrl: "https://github.com/acme-inc/acme",
};

const SITE: Record<string, string> = {
	"https://acme.dev/": `<html><body>
<nav><a href="/pricing">Pricing</a><a href="/blog">Blog</a><a href="/contact">Contact</a></nav>
<div class="banner">12.12 Sale: 40% off. Use code TWELVE40.</div>
<footer><a href="mailto:jane.doe@acme.dev">Jane</a></footer>
</body></html>`,
	"https://acme.dev/pricing": `<html><body>
<h2>12.12 Sale: 40% off all Pro plans</h2>
<p>Use code TWELVE40 at checkout. Offer ends December 13, 2026.</p>
<p>Pro S$29 per month.</p>
</body></html>`,
	"https://acme.dev/blog": `<html><body><a href="/blog/launch">Launch week</a></body></html>`,
	"https://acme.dev/contact": `<html><body>
<p>Partnerships: <a href="mailto:partners@acme.dev">partners@acme.dev</a></p>
<p>Security: security@acme.dev</p>
</body></html>`,
	"https://plain.io/": `<html><body><a href="/pricing">Pricing</a></body></html>`,
	"https://plain.io/pricing":
		"<html><body><p>Save 20% with yearly billing.</p></body></html>",
};

function fakeFetcher(pages: Record<string, string>): PoliteFetcher & {
	urls: string[];
} {
	const urls: string[] = [];
	return {
		urls,
		stats: { requests: 0, robotsBlocked: 0, robotsFiles: 0 },
		fetchPage(url) {
			urls.push(url);
			const html = pages[url];
			return html === undefined
				? Promise.reject(new Error(`HTTP 404 ${url}`))
				: Promise.resolve({ html, url });
		},
		fetchJson: () => Promise.reject(new Error("no GitHub in tests")),
	};
}

interface Harness {
	contacts: Map<string, ScrapedContact>;
	createCalls: Array<{ input: CreateDealInput; options: CreateDealOptions }>;
	deps: DealsStageDeps;
	lines: string[];
}

/** createDeal with the unique (campaignId, dealUrl) index of the real one. */
function harness(options: {
	aiExtract?: DealsStageDeps["aiExtract"];
	brands?: MerchantBrandRow[];
	contacts?: ScrapedContact[];
	entries?: MerchantEntryRow[];
	pages?: Record<string, string>;
}): Harness {
	const deals = new Map<string, string>();
	const contacts = new Map(
		(options.contacts ?? []).map((contact) => [contact.merchantUrl, contact])
	);
	const createCalls: Harness["createCalls"] = [];
	const lines: string[] = [];
	const store: DealsStore = {
		contactMerchantUrls: () => Promise.resolve(new Set(contacts.keys())),
		dealExists: (campaignId, dealUrl) =>
			Promise.resolve(deals.has(`${campaignId} ${dealUrl}`)),
		findCampaign: (slug) =>
			Promise.resolve(slug === CAMPAIGN.slug ? CAMPAIGN : null),
		insertContact: (contact) => {
			if (contacts.has(contact.merchantUrl)) {
				return Promise.resolve(false);
			}
			contacts.set(contact.merchantUrl, contact);
			return Promise.resolve(true);
		},
		merchantRows: () =>
			Promise.resolve({
				brands: options.brands ?? [],
				entries: options.entries ?? [ACME_ENTRY],
			}),
	};
	const createDeal = (
		input: CreateDealInput,
		createOptions: CreateDealOptions
	): Promise<CreateDealResult> => {
		createCalls.push({ input, options: createOptions });
		const key = `${input.campaignId} ${input.dealUrl}`;
		const existing = deals.get(key);
		if (existing) {
			return Promise.resolve({
				created: false,
				id: existing,
				rejected: false,
				status: "draft",
			});
		}
		const id = `deal-${deals.size + 1}`;
		deals.set(key, id);
		return Promise.resolve({
			created: true,
			id,
			rejected: false,
			status: "draft",
		});
	};
	const deps: DealsStageDeps = {
		aiExtract: options.aiExtract,
		connect: () => Promise.resolve(),
		createDeal,
		fetcher: fakeFetcher(options.pages ?? SITE),
		limitError: () => undefined,
		log: (line) => lines.push(line),
		now: () => new Date("2026-11-29T15:00:00.000Z"),
		store,
	};
	return { contacts, createCalls, deps, lines };
}

describe("deals merchants", () => {
	it("takes the https home of a merchant and skips platforms", () => {
		expect(merchantHome("http://acme.dev/x?y=1")).toBe("https://acme.dev/");
		expect(merchantHome("https://github.com/acme/acme")).toBeUndefined();
		expect(merchantHome("https://acme.vercel.app/")).toBeUndefined();
		expect(merchantHome("mailto:hi@acme.dev")).toBeUndefined();
	});

	it("keeps one merchant per site, brand website first, paid tools first", () => {
		const merchants = buildMerchants(
			[
				{
					_id: "e1",
					name: "Free Tool",
					homepageUrl: "https://free.dev",
					pricing: "free",
					viewCount: 999,
				},
				{
					_id: "e2",
					name: "Acme CLI",
					homepageUrl: "https://cli.acme.dev",
					pricing: "paid",
					brandId: "b1",
				},
				{
					_id: "e3",
					name: "Acme Docs",
					homepageUrl: "https://docs.acme.dev",
					pricing: "paid",
				},
				{
					_id: "e4",
					name: "Repo Only",
					homepageUrl: "https://github.com/x/y",
					pricing: "paid",
				},
			],
			[
				{ _id: "b1", name: "Acme Inc", website: "https://www.acme.dev" },
				{ _id: "b2", name: "Publisher", website: "https://publisher.com" },
			]
		);
		expect(
			merchants.map((merchant) => [merchant.name, merchant.homeUrl])
		).toEqual([
			["Acme Inc", "https://www.acme.dev/"],
			["Free Tool", "https://free.dev/"],
			["Publisher", "https://publisher.com/"],
		]);
		expect(merchants[0]?.entryId).toBe("e2");
		expect(merchants[2]?.entryId).toBeUndefined();
	});

	it("reads the GitHub organisation of a repository link", () => {
		expect(githubOwner("https://github.com/acme-inc/acme")).toBe("acme-inc");
		expect(githubOwner("https://gitlab.com/acme/acme")).toBeUndefined();
	});
});

describe("deals stage", () => {
	it("stores a found deal as a scraped draft for the campaign, never published", async () => {
		const { createCalls, deps } = harness({});
		const stats = await runDeals(deps, { campaign: "12-12-2026" });
		expect(stats.created).toBe(1);
		expect(createCalls).toHaveLength(1);
		const [call] = createCalls;
		expect(call?.options.source).toBe("scraped");
		expect(call?.input).not.toHaveProperty("status");
		expect(call?.input).not.toHaveProperty("featured");
		expect(call?.input).toMatchObject({
			campaignId: CAMPAIGN._id,
			entryId: ACME_ENTRY._id,
			merchantName: "Acme",
			merchantUrl: "https://acme.dev/",
			kind: "software",
			category: "developer-tools",
			code: "TWELVE40",
			discountPercent: 40,
			dealUrl: "https://acme.dev/pricing",
			sourcePageUrl: "https://acme.dev/pricing",
			countries: ["SG"],
			startsAt: CAMPAIGN.startsAt,
			endsAt: new Date("2026-12-13T23:59:59.000Z"),
		});
	});

	it("adds no second deal when it runs again", async () => {
		const { createCalls, deps } = harness({});
		await runDeals(deps, { campaign: "12-12-2026" });
		const again = await runDeals(deps, { campaign: "12-12-2026" });
		expect(again.created).toBe(0);
		expect(again.existing).toBe(1);
		expect(new Set(createCalls.map((call) => call.input.dealUrl)).size).toBe(1);
	});

	it("writes nothing in a dry run", async () => {
		const { createCalls, deps, lines } = harness({});
		const stats = await runDeals(deps, {
			campaign: "12-12-2026",
			dryRun: true,
		});
		expect(createCalls).toHaveLength(0);
		expect(stats.dealsFound).toBe(1);
		expect(lines.some((line) => line.includes("new (dry run)"))).toBe(true);
	});

	it("finds nothing on a page with only yearly billing savings", async () => {
		const { createCalls, deps } = harness({
			entries: [
				{
					_id: "e9",
					name: "Plain",
					homepageUrl: "https://plain.io",
					pricing: "paid",
				},
			],
		});
		const stats = await runDeals(deps, { campaign: "12-12-2026" });
		expect(stats.dealsFound).toBe(0);
		expect(createCalls).toHaveLength(0);
	});

	it("drops a deal the AI step says is none", async () => {
		const { createCalls, deps } = harness({
			aiExtract: () =>
				Promise.resolve({
					isDeal: false,
					headline: "",
					discountPercent: null,
					code: null,
					countries: [],
					endsAt: null,
				}),
		});
		const stats = await runDeals(deps, { campaign: "12-12-2026" });
		expect(stats.aiCalls).toBe(1);
		expect(stats.aiRejected).toBe(1);
		expect(createCalls).toHaveLength(0);
	});

	it("refuses an unknown campaign", async () => {
		const { deps } = harness({});
		await expect(runDeals(deps, { campaign: "nope" })).rejects.toThrow(
			"No campaign with slug nope"
		);
	});
});

describe("AI answer checks", () => {
	const text =
		"12.12 Sale: 40% off all Pro plans. Use code TWELVE40. Valid in Singapore.";
	const page = { detection: detectDeal(text, CAMPAIGN), text };
	const answer = (fields: Partial<DealAnswer>): DealAnswer => ({
		isDeal: true,
		headline: `40% off Pro ${String.fromCharCode(0x20_14)} 12.12 only`,
		discountPercent: 40,
		code: "TWELVE40",
		countries: ["sg"],
		endsAt: "2026-12-12",
		...fields,
	});

	it("uses the answer where the page backs it", () => {
		expect(mergeAiAnswer("Acme", page, answer({}))).toEqual({
			code: "TWELVE40",
			currencyCountry: undefined,
			discountPercent: 40,
			endsAt: new Date("2026-12-12T23:59:59.000Z"),
			headline: "40% off Pro, 12.12 only",
			validIn: ["SG"],
		});
	});

	it("never takes a code or percent that is not on the page", () => {
		const merged = mergeAiAnswer(
			"Acme",
			page,
			answer({ code: "MADEUP99", discountPercent: 70 })
		);
		expect(merged?.code).toBe("TWELVE40");
		expect(merged?.discountPercent).toBe(40);
	});
});

describe("deal contacts stage", () => {
	it("stores the business address from the contact page, without consent", async () => {
		const { contacts, deps } = harness({});
		const stats = await runDealContacts(deps, {});
		expect(stats.inserted).toBe(1);
		expect(contacts.get("https://acme.dev/")).toEqual({
			email: "partners@acme.dev",
			emailSource: "https://acme.dev/contact",
			merchantName: "Acme",
			merchantUrl: "https://acme.dev/",
		});
	});

	it("skips merchants that already have a contact and writes nothing in a dry run", async () => {
		const existing: ScrapedContact = {
			email: "hello@acme.dev",
			emailSource: "https://acme.dev/",
			merchantName: "Acme",
			merchantUrl: "https://acme.dev/",
		};
		const known = harness({ contacts: [existing] });
		expect((await runDealContacts(known.deps, {})).merchants).toBe(0);
		const dry = harness({});
		const stats = await runDealContacts(dry.deps, { dryRun: true });
		expect(stats.found).toBe(1);
		expect(dry.contacts.size).toBe(0);
	});

	it("only inserts: no optedOut, bounced or consent fields are written", () => {
		const write = contactInsert({
			email: "partners@acme.dev",
			emailSource: "https://acme.dev/contact",
			merchantName: "Acme",
			merchantUrl: "https://acme.dev/",
		});
		expect(Object.keys(write.update)).toEqual(["$setOnInsert"]);
		const fields = Object.keys(write.update.$setOnInsert);
		for (const field of ["optedOut", "bounced", "consentAt", "consentSource"]) {
			expect(fields).not.toContain(field);
		}
		expect(write.options).toEqual({ upsert: true });
	});
});
