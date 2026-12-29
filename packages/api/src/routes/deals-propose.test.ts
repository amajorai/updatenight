import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { buildDealDocument, DealInputError } from "@updatenight/db/deals";
import { fakeQuery } from "@updatenight/db/testing/fake-query";
import {
	matchesFilter,
	pickFields,
	sortRows,
} from "@updatenight/db/testing/memory-mongo";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

type Row = Record<string, unknown> & { _id: string };
type Filter = Record<string, unknown>;

const original = savedEnv("CORS_ORIGIN");
const WEB = "https://web.example";
const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY);

const OPEN = "c00000000000000000000001";
const SOON = "c00000000000000000000002";
const CLOSED = "c00000000000000000000003";

let campaigns: Row[] = [];
let deals: Row[] = [];
let nextId = 1;

function find(rows: () => Row[]) {
	return (filter: Filter) =>
		fakeQuery((log) =>
			sortRows(
				rows().filter((row) => matchesFilter(row, filter)),
				log.sort ?? {}
			)
				.slice(0, log.limit)
				.map((row) => pickFields(row, log.select ?? "") as Row)
		);
}

// The Mongo budget counters behind public write admission: a full counter
// matches nothing, and an upsert on it fails as a duplicate key.
const budgets = new Map<string, number>();
const budgetCollection = {
	createIndex: async () => "index",
	updateOne: (
		filter: { _id: string; count: { $lt?: number } },
		update: { $inc: { count: number } },
		options?: { upsert?: boolean }
	) => {
		const current = budgets.get(filter._id);
		const limit = filter.count.$lt;
		if (current === undefined && !options?.upsert) {
			return Promise.resolve({ modifiedCount: 0, upsertedCount: 0 });
		}
		if (limit === undefined || (current ?? 0) < limit) {
			budgets.set(filter._id, (current ?? 0) + update.$inc.count);
			return Promise.resolve({
				modifiedCount: current === undefined ? 0 : 1,
				upsertedCount: current === undefined ? 1 : 0,
			});
		}
		return options?.upsert
			? Promise.reject(Object.assign(new Error("dup"), { code: 11_000 }))
			: Promise.resolve({ modifiedCount: 0, upsertedCount: 0 });
	},
};

mock.module("@updatenight/db", () => ({
	connectMongo: async () => ({
		connection: {
			getClient: () => ({
				db: () => ({ collection: () => budgetCollection }),
			}),
		},
	}),
	View: { collection: { createIndex: async () => "index" } },
	Campaign: {
		find: find(() => campaigns),
		findOne: (filter: Filter) =>
			fakeQuery(
				() => campaigns.find((row) => matchesFilter(row, filter)) ?? null
			),
	},
	Deal: {
		find: find(() => deals),
		countDocuments: (filter: Filter) =>
			Promise.resolve(deals.filter((row) => matchesFilter(row, filter)).length),
	},
	DealInputError,
	// The real rules of createDeal, with its unique link per campaign.
	createDeal: (input: never, options: never) => {
		const fields = buildDealDocument(input, options) as unknown as Row;
		const known = deals.find(
			(row) =>
				String(row.campaignId) === String(fields.campaignId) &&
				row.dealUrl === fields.dealUrl
		);
		if (known) {
			return Promise.resolve({
				created: false,
				id: known._id,
				rejected: false,
				status: known.status,
			});
		}
		const id = `d${String(nextId++).padStart(23, "0")}`;
		deals.push({ ...fields, _id: id, createdAt: new Date() });
		return Promise.resolve({
			created: true,
			id,
			rejected: false,
			status: fields.status,
		});
	},
}));

const { dealsPropose } = await import("./deals-propose.ts");

let userId: string | null = "member-1";
const app = new Hono<AppEnv>();
app.use("*", async (c, next) => {
	c.set("user", (userId ? { id: userId } : null) as never);
	await next();
});
app.route("/deals", dealsPropose);

function campaign(id: string, slug: string, extra: Partial<Row> = {}): Row {
	return {
		_id: id,
		slug,
		name: `Sale ${slug}`,
		startsAt: at(10),
		endsAt: at(12),
		inviteAt: at(-5),
		countries: ["WW"],
		kinds: ["software", "shop"],
		status: "upcoming",
		...extra,
	};
}

function validBody(extra: Filter = {}): Filter {
	return {
		campaign: "open-sale",
		merchantName: "Acme",
		merchantUrl: "https://acme.com/about",
		headline: "30% off every plan",
		discountPercent: 30,
		code: "SAVE30",
		countries: ["SG"],
		dealUrl: "https://acme.com/pricing",
		kind: "software",
		...extra,
	};
}

async function propose(body: unknown, origin = WEB) {
	const response = await app.request("/deals/propose", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			// As a browser with a session sends it: the origin rule is for cookies.
			cookie: "a=b",
			Origin: origin,
		},
		body: JSON.stringify(body),
	});
	return { status: response.status, body: (await response.json()) as Filter };
}

async function overview() {
	const response = await app.request("/deals/propose");
	return {
		status: response.status,
		cache: response.headers.get("Cache-Control"),
		body: (await response.json()) as {
			campaigns: Filter[];
			proposals: Filter[];
		},
	};
}

beforeEach(() => {
	process.env.CORS_ORIGIN = WEB;
	userId = "member-1";
	budgets.clear();
	deals = [];
	campaigns = [
		campaign(OPEN, "open-sale"),
		campaign(SOON, "later-sale", { inviteAt: at(3) }),
		campaign(CLOSED, "closed-sale", { status: "closed" }),
	];
});

afterAll(original.restore);

describe("who can propose a deal", () => {
	it("asks for a sign-in to read and to send", async () => {
		userId = null;
		expect((await overview()).status).toBe(401);
		expect((await propose(validBody())).status).toBe(401);
		expect(deals).toHaveLength(0);
	});

	it("refuses a request from another site", async () => {
		const result = await propose(validBody(), "https://evil.example");
		expect(result.status).toBe(403);
		expect(deals).toHaveLength(0);
	});
});

describe("POST /api/deals/propose", () => {
	it("stores a draft from the member, and never a live or featured deal", async () => {
		const result = await propose(
			validBody({
				status: "published",
				featured: "hero",
				source: "admin",
				proposedBy: "member-2",
			})
		);
		expect(result.status).toBe(201);
		expect(result.body.deal).toMatchObject({ status: "draft" });
		expect(deals).toHaveLength(1);
		expect(deals[0]).toMatchObject({
			status: "draft",
			source: "member",
			featured: "none",
			proposedBy: "member-1",
			merchantName: "Acme",
			merchantUrl: "https://acme.com/about",
			dealUrl: "https://acme.com/pricing",
		});
		expect(deals[0]?.publishedAt).toBeUndefined();
	});

	it("names the fields that are missing or wrong", async () => {
		const empty = await propose({});
		expect(empty.status).toBe(400);
		expect(Object.keys(empty.body.fields as Filter).sort()).toEqual([
			"campaign",
			"countries",
			"dealUrl",
			"headline",
			"merchantName",
			"merchantUrl",
		]);
		const elsewhere = await propose(
			validBody({ dealUrl: "https://acme.com.evil.example/pricing" })
		);
		expect(elsewhere.status).toBe(400);
		expect(elsewhere.body.fields).toHaveProperty("dealUrl");
		const website = await propose(
			validBody({ merchantUrl: "http://acme.com" })
		);
		expect(website.body.fields).toHaveProperty("merchantUrl");
		expect(deals).toHaveLength(0);
	});

	it("refuses a sale that is closed, not open yet or unknown", async () => {
		for (const slug of ["closed-sale", "later-sale", "no-such-sale"]) {
			const result = await propose(validBody({ campaign: slug }));
			expect(result.status).toBe(409);
			expect(result.body.reason).toBe("closed");
		}
		expect(deals).toHaveLength(0);
	});

	it("takes the same link only once per sale", async () => {
		await propose(validBody());
		const again = await propose(validBody());
		expect(again.status).toBe(409);
		expect(again.body.reason).toBe("duplicate");
		expect(deals).toHaveLength(1);
	});

	it("takes at most five deals of a member per sale", async () => {
		deals = [1, 2, 3, 4, 5].map((n) => ({
			_id: `d${n}`,
			campaignId: OPEN,
			proposedBy: "member-1",
		}));
		const full = await propose(validBody());
		expect(full.status).toBe(409);
		expect(full.body.reason).toBe("limit");
		userId = "member-2";
		expect((await propose(validBody())).status).toBe(201);
	});

	it("stops a member that sends too often", async () => {
		const statuses: number[] = [];
		for (let n = 0; n < 30; n++) {
			statuses.push((await propose(validBody())).status);
		}
		expect(statuses[0]).toBe(201);
		expect(statuses.at(-1)).toBe(429);
	});
});

describe("GET /api/deals/propose", () => {
	it("lists the open sales and only the member's own proposals", async () => {
		await propose(validBody());
		userId = "member-2";
		await propose(validBody({ dealUrl: "https://acme.com/other" }));
		userId = "member-1";
		const { body, cache } = await overview();
		expect(cache).toBe("no-store");
		expect(body.campaigns).toEqual([
			expect.objectContaining({
				slug: "open-sale",
				submitted: 1,
				remaining: 4,
			}),
		]);
		expect(body.proposals).toHaveLength(1);
		expect(body.proposals[0]).toMatchObject({
			headline: "30% off every plan",
			merchantName: "Acme",
			state: "review",
		});
		expect(JSON.stringify(body)).not.toContain("member-");
	});
});
