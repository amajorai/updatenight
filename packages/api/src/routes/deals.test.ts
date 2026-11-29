import { beforeEach, describe, expect, it, mock } from "bun:test";

type Row = Record<string, unknown> & { _id: string };
type Filter = Record<string, unknown>;

// A small evaluator for the filters the deals routes build: equality,
// $in on scalars and arrays, $gt on dates.
function matches(row: Row, filter: Filter): boolean {
	return Object.entries(filter).every(([key, condition]) => {
		const value = row[key];
		if (
			condition &&
			typeof condition === "object" &&
			!(condition instanceof Date) &&
			!Array.isArray(condition)
		) {
			const ops = condition as { $gt?: Date; $in?: unknown[] };
			if (ops.$in) {
				const values = Array.isArray(value) ? value : [value];
				if (!values.some((item) => ops.$in?.includes(item))) {
					return false;
				}
			}
			if (ops.$gt && !(value instanceof Date && value > ops.$gt)) {
				return false;
			}
			return true;
		}
		return value === condition;
	});
}

// Runs the stages publicDealPipeline builds, in order.
function runPipeline(rows: Row[], pipeline: Filter[]): Row[] {
	let out = rows.map((row) => ({ ...row }));
	for (const stage of pipeline) {
		if (stage.$match) {
			out = out.filter((row) => matches(row, stage.$match as Filter));
		} else if (stage.$addFields) {
			// featuredRank: $indexOfArray of the tier, unknown tiers last.
			const { vars, in: choose } = (
				stage.$addFields as {
					featuredRank: {
						$let: {
							vars: { rank: { $indexOfArray: [string[], string] } };
							in: { $cond: [unknown, number, string] };
						};
					};
				}
			).featuredRank.$let;
			const order = vars.rank.$indexOfArray[0];
			const fallback = choose.$cond[1];
			out = out.map((row) => {
				const rank = order.indexOf(row.featured as string);
				return { ...row, featuredRank: rank < 0 ? fallback : rank };
			});
		} else if (stage.$sort) {
			const keys = Object.entries(stage.$sort as Record<string, 1 | -1>);
			out.sort((a, b) => {
				for (const [key, direction] of keys) {
					const left = a[key] instanceof Date ? +a[key] : (a[key] ?? 0);
					const right = b[key] instanceof Date ? +b[key] : (b[key] ?? 0);
					if (left < right) {
						return -direction;
					}
					if (left > right) {
						return direction;
					}
				}
				return 0;
			});
		} else if (typeof stage.$skip === "number") {
			out = out.slice(stage.$skip);
		} else if (typeof stage.$limit === "number") {
			out = out.slice(0, stage.$limit);
		} else if (stage.$project) {
			const fields = Object.keys(stage.$project as Filter);
			out = out.map((row) => {
				const projected: Row = { _id: row._id };
				for (const field of fields) {
					if (field in row) {
						projected[field] = row[field];
					}
				}
				return projected;
			});
		}
	}
	return out;
}

const NOW = Date.now();
const DAY = 86_400_000;
const at = (days: number) => new Date(NOW + days * DAY);

let campaignRows: Row[] = [];
let dealRows: Row[] = [];
let entryRows: Row[] = [];
let brandRows: Row[] = [];
const dealUpdates: { filter: Filter; update: Filter }[] = [];
const entryReads: Filter[] = [];
const brandReads: Filter[] = [];
const dealFindOnes: Filter[] = [];

function idQuery(rows: () => Row[], reads: Filter[]) {
	return (filter: { _id: { $in: string[] }; status?: string }) => {
		reads.push(filter);
		const query = {
			select: () => query,
			lean: () =>
				Promise.resolve(
					rows().filter(
						(row) =>
							filter._id.$in.includes(row._id) &&
							(filter.status === undefined || row.status === filter.status)
					)
				),
		};
		return query;
	};
}

function campaignQuery(filter: Filter) {
	const query = {
		select: () => query,
		sort: () => query,
		lean: () =>
			Promise.resolve(
				campaignRows
					.filter((row) => matches(row, filter))
					.sort((a, b) => +(a.startsAt as Date) - +(b.startsAt as Date))
			),
	};
	return query;
}

mock.module("@updatenight/db", () => ({
	Brand: { find: idQuery(() => brandRows, brandReads) },
	Entry: { find: idQuery(() => entryRows, entryReads) },
	Campaign: {
		find: campaignQuery,
		exists: (filter: Filter) =>
			Promise.resolve(campaignRows.find((row) => matches(row, filter)) ?? null),
	},
	Deal: {
		aggregate: (pipeline: Filter[]) =>
			Promise.resolve(runPipeline(dealRows, pipeline)),
		findOne: (filter: Filter) => {
			dealFindOnes.push(filter);
			let fields: string[] = [];
			const query = {
				select: (select: string) => {
					fields = select.split(" ");
					return query;
				},
				lean: () => {
					const row = dealRows.find((item) => matches(item, filter));
					if (!row) {
						return Promise.resolve(null);
					}
					const projected: Row = { _id: row._id };
					for (const field of fields) {
						if (field in row) {
							projected[field] = row[field];
						}
					}
					return Promise.resolve(projected);
				},
			};
			return query;
		},
		updateOne: (filter: Filter, update: Filter) => {
			dealUpdates.push({ filter, update });
			return Promise.resolve({ modifiedCount: 1 });
		},
	},
}));

const { campaigns, deals } = await import("./deals.ts");

const OPEN = "a00000000000000000000001";
const UPCOMING = "a00000000000000000000002";
const CLOSED = "a00000000000000000000003";
const ENDED = "a00000000000000000000004";

function deal(id: string, fields: Partial<Row>): Row {
	return {
		_id: id,
		campaignId: OPEN,
		merchantName: `Merchant ${id}`,
		merchantUrl: `https://${id}.example/`,
		dealUrl: `https://${id}.example/deal`,
		kind: "software",
		countries: ["SG"],
		headline: `Deal ${id}`,
		startsAt: at(-5),
		endsAt: at(5),
		status: "published",
		featured: "none",
		source: "scraped",
		sourcePageUrl: "https://source.example/page",
		clicks: 7,
		createdAt: at(-3),
		publishedAt: at(-3),
		...fields,
	};
}

beforeEach(() => {
	campaignRows = [
		{
			_id: UPCOMING,
			slug: "bfcm-2027",
			status: "upcoming",
			startsAt: at(300),
			endsAt: at(304),
		},
		{
			_id: OPEN,
			slug: "12-12-2026",
			status: "open",
			startsAt: at(10),
			endsAt: at(11),
		},
		{
			_id: CLOSED,
			slug: "closed-by-admin",
			status: "closed",
			startsAt: at(1),
			endsAt: at(20),
		},
		{
			_id: ENDED,
			slug: "ended-not-yet-closed",
			status: "open",
			startsAt: at(-10),
			endsAt: at(-1),
		},
	];
	dealRows = [];
	entryRows = [];
	brandRows = [];
	dealUpdates.length = 0;
	entryReads.length = 0;
	brandReads.length = 0;
	dealFindOnes.length = 0;
});

async function list(query: string) {
	const response = await deals.request(`/${query}`);
	return {
		status: response.status,
		body: (await response.json()) as {
			deals: Row[];
			nextCursor?: string;
			error?: string;
		},
	};
}

const ids = (rows: Row[]) => rows.map((row) => row._id);

describe("GET /api/campaigns", () => {
	it("lists open and upcoming campaigns that have not ended, soonest first", async () => {
		const response = await campaigns.request("/");
		const body = (await response.json()) as { campaigns: Row[] };
		expect(response.status).toBe(200);
		expect(body.campaigns.map((row) => row.slug)).toEqual([
			"12-12-2026",
			"bfcm-2027",
		]);
	});
});

describe("GET /api/deals filters", () => {
	it("returns only published deals that have not ended", async () => {
		dealRows = [
			deal("live", {}),
			deal("draft", { status: "draft" }),
			deal("expired", { status: "expired" }),
			deal("past-end", { endsAt: at(-0.01) }),
		];
		const { body } = await list("");
		expect(ids(body.deals)).toEqual(["live"]);
	});

	it("hides deals of closed campaigns and of campaigns past their end", async () => {
		dealRows = [
			deal("open", {}),
			deal("upcoming", { campaignId: UPCOMING }),
			deal("closed", { campaignId: CLOSED }),
			deal("ended", { campaignId: ENDED }),
		];
		const { body } = await list("");
		expect(ids(body.deals).sort()).toEqual(["open", "upcoming"]);
	});

	it("country=SG returns SG deals and worldwide deals, not other countries", async () => {
		dealRows = [
			deal("sg", { countries: ["SG"] }),
			deal("sg-my", { countries: ["MY", "SG"] }),
			deal("ww", { countries: ["WW"] }),
			deal("my", { countries: ["MY"] }),
		];
		const { body } = await list("?country=sg");
		expect(ids(body.deals).sort()).toEqual(["sg", "sg-my", "ww"]);
	});

	it("country=WW returns only worldwide deals", async () => {
		dealRows = [
			deal("sg", { countries: ["SG"] }),
			deal("ww", { countries: ["WW"] }),
		];
		const { body } = await list("?country=WW");
		expect(ids(body.deals)).toEqual(["ww"]);
	});

	it("rejects a country that is not two letters", async () => {
		const { status } = await list("?country=Singapore");
		expect(status).toBe(400);
	});

	it("filters by campaign slug, kind and category", async () => {
		dealRows = [
			deal("soft-dev", { category: "developer-tools" }),
			deal("soft-design", { category: "design" }),
			deal("shop-dev", { kind: "shop", category: "developer-tools" }),
			deal("bfcm", { campaignId: UPCOMING, category: "developer-tools" }),
		];
		const { body } = await list(
			"?campaign=12-12-2026&kind=software&category=developer-tools"
		);
		expect(ids(body.deals)).toEqual(["soft-dev"]);
	});

	it("answers 404 for an unknown campaign and an empty list for a closed one", async () => {
		expect((await list("?campaign=nope")).status).toBe(404);
		dealRows = [deal("closed", { campaignId: CLOSED })];
		const closed = await list("?campaign=closed-by-admin");
		expect(closed.status).toBe(200);
		expect(closed.body.deals).toEqual([]);
	});
});

describe("GET /api/deals order, fields and pages", () => {
	it("puts hero first, then pass, then featured, then the newest", async () => {
		dealRows = [
			deal("old", { publishedAt: at(-4) }),
			deal("featured", { featured: "featured", publishedAt: at(-4) }),
			deal("new", { publishedAt: at(-1) }),
			deal("pass", { featured: "pass", publishedAt: at(-4) }),
			deal("hero", { featured: "hero", publishedAt: at(-4) }),
		];
		const { body } = await list("");
		expect(ids(body.deals)).toEqual(["hero", "pass", "featured", "new", "old"]);
	});

	it("leaves out source, review and click fields", async () => {
		dealRows = [
			deal("one", { code: "SAVE10", entryId: "e00000000000000000000001" }),
		];
		const { body } = await list("");
		const [first] = body.deals;
		expect(first?.code).toBe("SAVE10");
		expect(first?.campaignId).toBe(OPEN);
		expect(first?.entryId).toBe("e00000000000000000000001");
		for (const field of [
			"source",
			"sourcePageUrl",
			"clicks",
			"status",
			"publishedAt",
		]) {
			expect(first).not.toHaveProperty(field);
		}
	});

	it("joins the published catalog entry and its brand logo", async () => {
		const withLogo = "e00000000000000000000001";
		const noBrand = "e00000000000000000000002";
		const draft = "e00000000000000000000003";
		const brand = "b00000000000000000000001";
		entryRows = [
			{
				_id: withLogo,
				name: "Notes",
				slug: "notes",
				kind: "tool",
				status: "published",
				brandId: brand,
			},
			{
				_id: noBrand,
				name: "Kit",
				slug: "kit",
				kind: "mcp",
				status: "published",
			},
			{
				_id: draft,
				name: "Hidden",
				slug: "hidden",
				kind: "tool",
				status: "draft",
			},
		];
		brandRows = [{ _id: brand, logo: "https://cdn.example/notes.png" }];
		dealRows = [
			deal("a", { entryId: withLogo, publishedAt: at(-1) }),
			deal("b", { entryId: noBrand, publishedAt: at(-2) }),
			deal("c", { entryId: draft, publishedAt: at(-3) }),
			deal("d", { publishedAt: at(-4) }),
			deal("e", { entryId: withLogo, publishedAt: at(-5) }),
		];
		const { body } = await list("");
		const byId = Object.fromEntries(body.deals.map((row) => [row._id, row]));
		expect(byId.a?.entry).toEqual({
			name: "Notes",
			slug: "notes",
			kind: "tool",
			logo: "https://cdn.example/notes.png",
		});
		expect(byId.e?.entry).toEqual(byId.a?.entry);
		expect(byId.b?.entry).toEqual({ name: "Kit", slug: "kit", kind: "mcp" });
		// A draft entry is not shown; the deal keeps its entryId only.
		expect(byId.c).not.toHaveProperty("entry");
		expect(byId.c?.entryId).toBe(draft);
		expect(byId.d).not.toHaveProperty("entry");
		// One entry read for the page, each id once, published only.
		expect(entryReads).toHaveLength(1);
		expect(entryReads[0]).toEqual({
			_id: { $in: [withLogo, noBrand, draft] },
			status: "published",
		});
		expect(brandReads).toHaveLength(1);
	});

	it("reads no entries when no deal on the page has one", async () => {
		dealRows = [deal("plain", {})];
		const { body } = await list("");
		expect(body.deals[0]).not.toHaveProperty("entry");
		expect(entryReads).toHaveLength(0);
		expect(brandReads).toHaveLength(0);
	});

	it("pages with a cursor until no deal is left", async () => {
		dealRows = [1, 2, 3, 4, 5].map((n) =>
			deal(`d${n}`, { publishedAt: at(-n) })
		);
		const first = await list("?limit=2");
		expect(ids(first.body.deals)).toEqual(["d1", "d2"]);
		expect(first.body.nextCursor).toBeString();
		const second = await list(`?limit=2&cursor=${first.body.nextCursor}`);
		expect(ids(second.body.deals)).toEqual(["d3", "d4"]);
		const third = await list(`?limit=2&cursor=${second.body.nextCursor}`);
		expect(ids(third.body.deals)).toEqual(["d5"]);
		expect(third.body.nextCursor).toBeUndefined();
	});

	it("rejects a cursor it did not make", async () => {
		expect((await list("?cursor=not-a-cursor")).status).toBe(400);
	});
});

describe("GET /api/deals/:id", () => {
	const LIVE = "d0000000000000000000000a";
	const ENTRY = "e00000000000000000000001";
	const BRAND = "b00000000000000000000001";

	async function one(id: string) {
		const response = await deals.request(`/${id}`);
		return {
			status: response.status,
			body: (await response.json()) as { deal?: Row; error?: string },
		};
	}

	it("returns a published deal with its entry name and logo, no private fields", async () => {
		entryRows = [
			{
				_id: ENTRY,
				name: "Notes",
				slug: "notes",
				kind: "tool",
				status: "published",
				brandId: BRAND,
			},
		];
		brandRows = [{ _id: BRAND, logo: "https://cdn.example/notes.png" }];
		dealRows = [deal(LIVE, { code: "SAVE10", entryId: ENTRY })];
		const { status, body } = await one(LIVE);
		expect(status).toBe(200);
		expect(body.deal?._id).toBe(LIVE);
		expect(body.deal?.code).toBe("SAVE10");
		expect(body.deal?.campaignId).toBe(OPEN);
		expect(body.deal?.entry).toEqual({
			name: "Notes",
			slug: "notes",
			kind: "tool",
			logo: "https://cdn.example/notes.png",
		});
		for (const field of [
			"source",
			"sourcePageUrl",
			"clicks",
			"status",
			"publishedAt",
		]) {
			expect(body.deal).not.toHaveProperty(field);
		}
	});

	it("leaves out a draft entry and reads no entry for a deal without one", async () => {
		entryRows = [
			{
				_id: ENTRY,
				name: "Hidden",
				slug: "hidden",
				kind: "tool",
				status: "draft",
			},
		];
		dealRows = [
			deal(LIVE, { entryId: ENTRY }),
			deal("d0000000000000000000000b", {}),
		];
		const withDraft = await one(LIVE);
		expect(withDraft.body.deal).not.toHaveProperty("entry");
		expect(withDraft.body.deal?.entryId).toBe(ENTRY);
		entryReads.length = 0;
		const plain = await one("d0000000000000000000000b");
		expect(plain.status).toBe(200);
		expect(plain.body.deal).not.toHaveProperty("entry");
		expect(entryReads).toHaveLength(0);
	});

	it("answers 404 for drafts, expired or ended deals and hidden campaigns", async () => {
		dealRows = [
			deal("d00000000000000000000001", { status: "draft" }),
			deal("d00000000000000000000002", { status: "expired" }),
			deal("d00000000000000000000003", { endsAt: at(-0.01) }),
			deal("d00000000000000000000004", { campaignId: CLOSED }),
			deal("d00000000000000000000005", { campaignId: ENDED }),
		];
		for (const row of dealRows) {
			const { status, body } = await one(row._id);
			expect(status).toBe(404);
			expect(body.deal).toBeUndefined();
		}
		expect((await one("d0000000000000000000ffff")).status).toBe(404);
	});

	it("finds an id written in upper case and takes no path that is not an id", async () => {
		dealRows = [deal(LIVE, {})];
		expect((await one(LIVE.toUpperCase())).status).toBe(200);
		expect(dealFindOnes[0]).toMatchObject({ _id: LIVE, status: "published" });
		dealFindOnes.length = 0;
		expect((await deals.request("/submit")).status).toBe(404);
		expect(dealFindOnes).toHaveLength(0);
	});
});

describe("POST /api/deals/:id/click", () => {
	const id = "d00000000000000000000001";
	const click = (ip: string) =>
		deals.request(`/${id}/click`, {
			method: "POST",
			headers: { "x-forwarded-for": ip },
		});

	it("counts a published deal's click once per visitor in the window", async () => {
		expect((await click("203.0.113.1")).status).toBe(204);
		expect((await click("203.0.113.1")).status).toBe(204);
		expect((await click("203.0.113.2")).status).toBe(204);
		expect(dealUpdates).toHaveLength(2);
		expect(dealUpdates[0]).toEqual({
			filter: { _id: id, status: "published" },
			update: { $inc: { clicks: 1 } },
		});
	});

	it("does not take a path that is not a deal id", async () => {
		const response = await deals.request("/submit/click", { method: "POST" });
		expect(response.status).toBe(404);
		expect(dealUpdates).toHaveLength(0);
	});
});
