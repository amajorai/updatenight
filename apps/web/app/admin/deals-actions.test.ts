import { beforeEach, describe, expect, it, mock } from "bun:test";

interface FetchCall {
	init?: RequestInit;
	path: string;
}

/** One queued answer of the mocked serverFetch: a value or an HTTP error. */
type Answer = { error: { status: number } } | { value: unknown };

const calls: FetchCall[] = [];
let answers: Answer[] = [];
let fallback: Answer = { value: {} };

class FakeApiError extends Error {
	readonly status: number;

	constructor(status: number, path: string) {
		super(`API error ${status}: ${path}`);
		this.status = status;
	}
}

const serverFetch = mock((path: string, init?: RequestInit) => {
	calls.push({ path, init });
	const answer = answers.shift() ?? fallback;
	if ("error" in answer) {
		return Promise.reject(new FakeApiError(answer.error.status, path));
	}
	return Promise.resolve(answer.value);
});

mock.module("@/src/lib/server-api", () => ({ serverFetch }));

const [deals, campaigns, contacts] = await Promise.all([
	import("./deals/actions.ts"),
	import("./campaigns/actions.ts"),
	import("./merchant-contacts/actions.ts"),
]);

function body(index: number): unknown {
	const raw = calls[index]?.init?.body;
	return typeof raw === "string" ? JSON.parse(raw) : undefined;
}

function methods(): [string, string][] {
	return calls.map(({ path, init }) => [path, init?.method ?? "GET"]);
}

function dealRows(count: number, start = 0) {
	return Array.from({ length: count }, (_, index) => ({
		_id: `d${start + index}`,
		campaignId: "c1",
		status: "draft",
	}));
}

beforeEach(() => {
	calls.length = 0;
	answers = [];
	fallback = { value: {} };
	serverFetch.mockClear();
});

describe("deals list action", () => {
	it("follows the total across pages of 200", async () => {
		answers = [
			{ value: { deals: dealRows(200), total: 250, page: 1, limit: 200 } },
			{ value: { deals: dealRows(50, 200), total: 250, page: 2, limit: 200 } },
		];
		const rows = await deals.fetchAdminDealsAction({
			campaign: "c1",
			status: "draft",
		});
		expect(rows).toHaveLength(250);
		expect(methods()).toEqual([
			["/api/admin/deals?status=draft&campaign=c1&page=1&limit=200", "GET"],
			["/api/admin/deals?status=draft&campaign=c1&page=2&limit=200", "GET"],
		]);
	});

	it("keeps the pages read before a failure", async () => {
		answers = [
			{ value: { deals: dealRows(200), total: 600 } },
			{ error: { status: 500 } },
		];
		const rows = await deals.fetchAdminDealsAction();
		expect(rows).toHaveLength(200);
		expect(calls).toHaveLength(2);
	});

	it("returns an empty list when the route is missing", async () => {
		answers = [{ error: { status: 404 } }];
		expect(await deals.fetchAdminDealsAction()).toEqual([]);
	});
});

describe("single deal action", () => {
	const id = "a".repeat(24);

	it("uses the single-deal route when it answers", async () => {
		answers = [{ value: { deal: { _id: id, status: "draft" } } }];
		expect(await deals.fetchAdminDealAction(id)).toEqual({
			_id: id,
			status: "draft",
		});
		expect(calls).toHaveLength(1);
	});

	it("falls back to the list when the single route is missing", async () => {
		answers = [
			{ error: { status: 404 } },
			{ value: { deals: [{ _id: "x" }, { _id: id }], total: 2 } },
		];
		expect(await deals.fetchAdminDealAction(id)).toEqual({ _id: id });
		expect(calls[1]?.path).toBe("/api/admin/deals?page=1&limit=200");
	});

	it("returns null when the deal is nowhere", async () => {
		answers = [{ error: { status: 404 } }, { value: { deals: [], total: 0 } }];
		expect(await deals.fetchAdminDealAction(id)).toBeNull();
	});
});

describe("deal changes", () => {
	it("rejects each deal with its own PATCH and the reject flag", async () => {
		answers = [
			{ value: { deal: { _id: "d1" } } },
			{ error: { status: 400 } },
			{ value: { deal: { _id: "d3" } } },
		];
		const result = await deals.bulkDealStatusAction(
			["d1", "d2", "d3"],
			"expired"
		);
		expect(result).toEqual({ failed: ["d2"], ok: false });
		expect(methods()).toEqual([
			["/api/admin/deals/d1", "PATCH"],
			["/api/admin/deals/d2", "PATCH"],
			["/api/admin/deals/d3", "PATCH"],
		]);
		expect(body(0)).toEqual({ reject: true, status: "expired" });
	});

	it("publishes with the status only", async () => {
		const result = await deals.bulkDealStatusAction(["d1"], "publish");
		expect(result).toEqual({ failed: [], ok: true });
		expect(body(0)).toEqual({ status: "published" });
	});

	it("names a conflict when an edit is refused", async () => {
		answers = [{ error: { status: 409 } }];
		const result = await deals.updateDealAction("d1", {
			affiliateUrl: "",
			category: "",
			code: "",
			countries: ["SG"],
			dealUrl: "https://example.test/deal",
			discountPercent: null,
			endsAt: "2026-12-12T23:59:00.000Z",
			headline: "30% off",
			kind: "software",
			merchantName: "Example",
			merchantUrl: "https://example.test",
			startsAt: "2026-12-12T00:00:00.000Z",
			status: "draft",
		});
		expect(result.ok).toBe(false);
		expect(result.error).toContain("already used");
		expect(body(0)).toMatchObject({ discountPercent: null, code: "" });
	});
});

describe("campaign actions", () => {
	const input = {
		countries: ["WW"],
		endsAt: "2026-12-12T23:59:59.999Z",
		inviteAt: "2026-11-12T00:00:00.000Z",
		kinds: ["software" as const],
		name: "12.12 2026",
		reminderAt: "2026-12-05T00:00:00.000Z",
		slug: "12-12-2026",
		startsAt: "2026-12-12T00:00:00.000Z",
		status: "upcoming" as const,
	};

	it("creates with POST and reads the wrapped campaign", async () => {
		answers = [{ value: { campaign: { _id: "c1", ...input } } }];
		const result = await campaigns.createCampaignAction(input);
		expect(result.ok).toBe(true);
		expect(result.campaign?._id).toBe("c1");
		expect(methods()).toEqual([["/api/admin/campaigns", "POST"]]);
		expect(body(0)).toEqual(input);
	});

	it("explains a taken slug", async () => {
		answers = [{ error: { status: 409 } }];
		const result = await campaigns.updateCampaignAction("c1", input);
		expect(methods()).toEqual([["/api/admin/campaigns/c1", "PATCH"]]);
		expect(result).toEqual({
			ok: false,
			error: "That slug or deal link is already used in this campaign.",
		});
	});
});

describe("merchant contact actions", () => {
	it("only ever sends optedOut true", async () => {
		await contacts.optOutMerchantContactAction("m1");
		expect(methods()).toEqual([["/api/admin/merchant-contacts/m1", "PATCH"]]);
		expect(body(0)).toEqual({ optedOut: true });
	});

	it("says when the contacts route is not there", async () => {
		answers = [{ error: { status: 404 } }];
		expect(await contacts.fetchMerchantContactsAction()).toEqual({
			available: false,
			contacts: [],
		});
	});

	it("reads contacts bare or wrapped", async () => {
		answers = [
			{ value: { contacts: [{ _id: "m1" }] } },
			{ value: [{ _id: "m2" }] },
		];
		expect((await contacts.fetchMerchantContactsAction()).contacts).toEqual([
			{ _id: "m1" },
		]);
		expect((await contacts.fetchMerchantContactsAction()).contacts).toEqual([
			{ _id: "m2" },
		]);
	});
});
