import { beforeEach, describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

process.env.BETTER_AUTH_SECRET ??=
	"referral-route-test-secret-with-more-than-32-characters";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.CORS_ORIGIN ??= "http://localhost:3001";
const WEB_ORIGIN = process.env.CORS_ORIGIN ?? "http://localhost:3001";

const referralRules = await import("@updatenight/db/referrals");
const { memoryReferralStore } = await import(
	"@updatenight/db/referral-memory-store"
);

const REFERRER = "64f0c0ffee0ddba11c0ffee1";
const FRIEND = "64f0c0ffee0ddba11c0ffee2";
const ADMIN = "64f0c0ffee0ddba11c0ffee3";
const OLD_USER = "64f0c0ffee0ddba11c0ffee4";
const REFERRAL_ID = "64f0c0ffee0ddba11c0ffea1";
const CODE = "abcd2345";
const CODE_SHAPE = /^[a-hjkmnp-z2-9]{8}$/;
const DAY = 86_400_000;

let store = memoryReferralStore();

// Stands in for the Mongo budget counters behind the rate limits.
let budgetOpen = true;
const reserveBudget = mock(() =>
	Promise.resolve({ modifiedCount: budgetOpen ? 1 : 0, upsertedCount: 0 })
);
const createIndex = mock(() => Promise.resolve("index"));
const connectMongo = mock(() =>
	Promise.resolve({
		connection: {
			getClient: () => ({
				db: () => ({
					collection: () => ({ createIndex, updateOne: reserveBudget }),
				}),
			}),
		},
	})
);
const auditEntries: Record<string, unknown>[] = [];

mock.module("@updatenight/db", () => ({
	...referralRules,
	mongoReferralStore: () => store,
	connectMongo,
	View: { collection: { createIndex } },
	AuditLog: {
		create: (entry: Record<string, unknown>) => {
			auditEntries.push(entry);
			return Promise.resolve(entry);
		},
	},
}));

type Grant = { ok: false; reason: string } | { ok: true };
let rewardsOn = false;
let discountSet = false;
const grantReferralReward = mock(
	(_id: string, _options: { byHand?: boolean }): Promise<Grant> => {
		const result: Grant = rewardsOn
			? { ok: true }
			: { ok: false, reason: "disabled" };
		return Promise.resolve(result);
	}
);
mock.module("@updatenight/payments", () => ({
	grantReferralReward,
	referralDiscountReady: () => discountSet,
	referralRewardsOn: () => rewardsOn,
}));

const { adminReferrals, referrals } = await import("./referrals.ts");

let currentUser: AppEnv["Variables"]["user"] = null;
const app = new Hono<AppEnv>();
app.use("*", async (c, next) => {
	c.set("session", null);
	c.set("user", currentUser);
	await next();
});
app.route("/referrals", referrals);
app.route("/admin/referrals", adminReferrals);

const signIn = (id: string, role = "user") => {
	currentUser = { id, email: `${id}@example.test`, role };
};

const post = (
	path: string,
	body: unknown,
	headers: Record<string, string> = {}
) =>
	app.request(path, {
		method: "POST",
		headers: { "Content-Type": "application/json", ...headers },
		body: JSON.stringify(body),
	});

beforeEach(() => {
	const now = Date.now();
	store = memoryReferralStore([
		{
			id: REFERRER,
			email: "ada@example.com",
			name: "Ada Lovelace",
			createdAt: new Date(now - 90 * DAY),
		},
		{
			id: FRIEND,
			email: "maya.lin@example.com",
			name: "Maya Lin",
			createdAt: new Date(now - 60_000),
		},
		{
			id: OLD_USER,
			email: "noor@example.com",
			name: "Noor",
			createdAt: new Date(now - 30 * DAY),
		},
	]);
	store.codes.push({ userId: REFERRER, code: CODE });
	currentUser = null;
	budgetOpen = true;
	rewardsOn = false;
	discountSet = false;
	auditEntries.length = 0;
	reserveBudget.mockClear();
	grantReferralReward.mockClear();
});

describe("GET /referrals/resolve/:code", () => {
	it("says whether a code exists and nothing about its owner", async () => {
		const known = await app.request(`/referrals/resolve/${CODE}`);
		expect(known.status).toBe(200);
		const text = await known.text();
		expect(JSON.parse(text)).toEqual({ valid: true });
		expect(text).not.toContain(REFERRER);

		const unknown = await app.request("/referrals/resolve/zzzz9999");
		expect(await unknown.json()).toEqual({ valid: false });
	});

	it("answers a malformed code without a lookup and without using the budget", async () => {
		const values = [
			REFERRER,
			"abcd234",
			"abcd2345x",
			"abcd234%24",
			"..%2F..%2Fadmin",
			"%7B%22%24ne%22%3A%22%22%7D",
		];
		for (const value of values) {
			const response = await app.request(`/referrals/resolve/${value}`);
			expect(await response.json()).toEqual({ valid: false });
		}
		expect(reserveBudget).not.toHaveBeenCalled();
	});

	it("is rate limited", async () => {
		budgetOpen = false;
		const response = await app.request(`/referrals/resolve/${CODE}`);
		expect(response.status).toBe(429);
		expect(await response.json()).toEqual({ error: "Too many requests" });
	});

	it("counts every lookup against the visitor's address and the day", async () => {
		await app.request(`/referrals/resolve/${CODE}`, {
			headers: { "x-forwarded-for": "203.0.113.7" },
		});
		const keys = reserveBudget.mock.calls.map((call) =>
			String((call as unknown as [{ _id: string }])[0]._id)
		);
		expect(keys.some((key) => key.startsWith("referral-visit:global:"))).toBe(
			true
		);
		expect(keys.some((key) => key.startsWith("referral-visit:identity:"))).toBe(
			true
		);
	});
});

describe("GET /referrals/offer", () => {
	it("tells a signed-out visitor whether the discount is set up, and nothing else", async () => {
		const off = await app.request("/referrals/offer");
		expect(off.status).toBe(200);
		expect(off.headers.get("cache-control")).toBe("no-store");
		expect(await off.json()).toEqual({ discount: false });

		discountSet = true;
		const on = await app.request("/referrals/offer");
		expect(await on.json()).toEqual({ discount: true });
		// No lookup and no budget: the answer comes from the settings alone.
		expect(reserveBudget).not.toHaveBeenCalled();
		expect(store.codes).toHaveLength(1);
	});
});

describe("GET /referrals/me", () => {
	it("needs a signed-in user", async () => {
		const response = await app.request("/referrals/me");
		expect(response.status).toBe(401);
	});

	it("creates the user's code on first request and keeps it", async () => {
		signIn(FRIEND);
		const first = (await (await app.request("/referrals/me")).json()) as {
			code: string;
		};
		const second = (await (await app.request("/referrals/me")).json()) as {
			code: string;
		};
		expect(first.code).toMatch(CODE_SHAPE);
		expect(second.code).toBe(first.code);
		expect(store.codes.filter((row) => row.userId === FRIEND)).toHaveLength(1);
	});

	it("lists friends with a masked label and no personal data", async () => {
		store.referrals.push({
			id: REFERRAL_ID,
			referrerUserId: REFERRER,
			referredUserId: FRIEND,
			code: CODE,
			source: "invite",
			status: "rejected",
			rejectedReason: "self_referral_device",
			ipHash: "0123456789abcdef0123456789abcdef",
			orderId: "order-1",
			createdAt: new Date("2026-11-01T00:00:00.000Z"),
		});
		signIn(REFERRER);
		const response = await app.request("/referrals/me");
		const text = await response.text();
		const body = JSON.parse(text) as {
			code: string;
			counts: Record<string, number>;
			friends: Record<string, unknown>[];
			rewardsEnabled: boolean;
		};
		expect(body.code).toBe(CODE);
		expect(body.rewardsEnabled).toBe(false);
		expect(body.counts).toEqual({
			pending: 0,
			qualified: 0,
			rewarded: 0,
			rejected: 1,
		});
		expect(body.friends).toEqual([
			{
				id: REFERRAL_ID,
				label: "ma•••",
				status: "rejected",
				joinedAt: "2026-11-01T00:00:00.000Z",
			},
		]);
		for (const secret of [
			"maya",
			"Maya",
			"example.com",
			FRIEND,
			"0123456789abcdef",
			"order-1",
			"self_referral",
		]) {
			expect(text).not.toContain(secret);
		}
	});

	it("counts the free months of the last 365 days only", async () => {
		const now = Date.now();
		const rewarded = (id: string, rewardedAt: Date | undefined) => ({
			id,
			referrerUserId: REFERRER,
			referredUserId: `64f0c0ffee0ddba11c0ff${id}`,
			code: CODE,
			source: "invite" as const,
			status: "rewarded" as const,
			rewardedAt,
			createdAt: new Date(now - 500 * DAY),
		});
		store.referrals.push(
			rewarded("a01", new Date(now - 10 * DAY)),
			rewarded("a02", new Date(now - 364 * DAY)),
			rewarded("a03", new Date(now - 366 * DAY)),
			rewarded("a04", undefined),
			{
				id: "a05",
				referrerUserId: REFERRER,
				referredUserId: "64f0c0ffee0ddba11c0ffa05",
				code: CODE,
				source: "invite",
				status: "qualified",
				qualifiedAt: new Date(now - 2 * DAY),
				createdAt: new Date(now - 5 * DAY),
			}
		);
		signIn(REFERRER);
		const body = (await (await app.request("/referrals/me")).json()) as {
			counts: Record<string, number>;
			earnedThisYear: number;
		};
		expect(body.earnedThisYear).toBe(2);
		expect(body.counts.rewarded).toBe(4);
		expect(body.counts.qualified).toBe(1);
	});

	it("says which parts of the program are switched on", async () => {
		signIn(REFERRER);
		const off = (await (await app.request("/referrals/me")).json()) as {
			discountReady: boolean;
			rewardsEnabled: boolean;
		};
		expect(off.discountReady).toBe(false);
		expect(off.rewardsEnabled).toBe(false);

		discountSet = true;
		rewardsOn = true;
		const on = (await (await app.request("/referrals/me")).json()) as {
			discountReady: boolean;
			rewardsEnabled: boolean;
		};
		expect(on.discountReady).toBe(true);
		expect(on.rewardsEnabled).toBe(true);
	});

	it("shows only the caller's own referrals", async () => {
		store.referrals.push({
			id: REFERRAL_ID,
			referrerUserId: REFERRER,
			referredUserId: FRIEND,
			code: CODE,
			source: "invite",
			status: "pending",
			createdAt: new Date("2026-11-01T00:00:00.000Z"),
		});
		signIn(OLD_USER);
		const body = (await (await app.request("/referrals/me")).json()) as {
			friends: unknown[];
		};
		expect(body.friends).toEqual([]);
	});
});

describe("GET /referrals/code", () => {
	it("needs a signed-in user", async () => {
		const response = await app.request("/referrals/code");
		expect(response.status).toBe(401);
		expect(store.codes).toHaveLength(1);
	});

	it("gives the caller's own code, the same one the dashboard shows", async () => {
		signIn(REFERRER);
		const response = await app.request("/referrals/code");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("no-store");
		expect(await response.json()).toEqual({ code: CODE });

		signIn(FRIEND);
		const made = (await (await app.request("/referrals/code")).json()) as {
			code: string;
		};
		expect(made.code).toMatch(CODE_SHAPE);
		expect(made.code).not.toBe(CODE);
		const dashboard = (await (await app.request("/referrals/me")).json()) as {
			code: string;
		};
		expect(dashboard.code).toBe(made.code);
		expect(store.codes.filter((row) => row.userId === FRIEND)).toHaveLength(1);
	});
});

describe("POST /referrals/claim", () => {
	it("needs a signed-in user", async () => {
		const response = await post("/referrals/claim", { ref: CODE });
		expect(response.status).toBe(401);
		expect(store.referrals).toHaveLength(0);
	});

	it("refuses a cookie request from another origin", async () => {
		signIn(FRIEND);
		const response = await post(
			"/referrals/claim",
			{ ref: CODE },
			{ cookie: "session=abc", origin: "https://evil.example" }
		);
		expect(response.status).toBe(403);
		expect(store.referrals).toHaveLength(0);
	});

	it("records the code's owner as referrer of the session user", async () => {
		signIn(FRIEND);
		const response = await post(
			"/referrals/claim",
			{ ref: CODE },
			{ cookie: "session=abc", origin: WEB_ORIGIN }
		);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(store.referrals).toHaveLength(1);
		expect(store.referrals[0]).toMatchObject({
			referrerUserId: REFERRER,
			referredUserId: FRIEND,
			status: "pending",
		});
	});

	it("has no field for a referrer or another user", async () => {
		signIn(FRIEND);
		const bodies = [
			{ ref: CODE, referrerUserId: OLD_USER },
			{ ref: CODE, userId: OLD_USER },
			{ ref: CODE, referredUserId: OLD_USER },
			{ referrerUserId: REFERRER },
			{ ref: { $ne: "" } },
			{ ref: "x".repeat(97) },
			{},
		];
		for (const body of bodies) {
			const response = await post("/referrals/claim", body);
			expect(response.status).toBe(400);
		}
		expect(store.referrals).toHaveLength(0);
	});

	it("does not take a user id as a ref", async () => {
		signIn(FRIEND);
		const response = await post("/referrals/claim", { ref: REFERRER });
		expect(await response.json()).toEqual({ ok: true });
		expect(store.referrals).toHaveLength(0);
	});

	it("ignores an account that is older than a day", async () => {
		signIn(OLD_USER);
		const response = await post("/referrals/claim", { ref: CODE });
		expect(await response.json()).toEqual({ ok: true });
		expect(store.referrals).toHaveLength(0);
	});

	it("ignores a user's own code", async () => {
		const self = store.users.get(REFERRER);
		if (self) {
			self.createdAt = new Date();
		}
		signIn(REFERRER);
		const response = await post("/referrals/claim", { ref: CODE });
		expect(await response.json()).toEqual({ ok: true });
		expect(store.referrals).toHaveLength(0);
	});

	it("gives the same answer for a code nobody owns", async () => {
		signIn(FRIEND);
		const response = await post("/referrals/claim", { ref: "zzzz9999" });
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(store.referrals).toHaveLength(0);
	});

	it("is rate limited per account", async () => {
		signIn(FRIEND);
		budgetOpen = false;
		const response = await post("/referrals/claim", { ref: CODE });
		expect(response.status).toBe(429);
		expect(store.referrals).toHaveLength(0);
	});
});

function seedQualified(status: "qualified" | "rewarded" = "qualified") {
	store.referrals.push({
		id: REFERRAL_ID,
		referrerUserId: REFERRER,
		referredUserId: FRIEND,
		code: CODE,
		source: "invite",
		status,
		orderId: "order-1",
		qualifiedAt: new Date(Date.now() - 20 * DAY),
		createdAt: new Date(Date.now() - 30 * DAY),
	});
}

describe("admin referral routes", () => {
	it("are closed to visitors and to ordinary users", async () => {
		seedQualified();
		const calls = [
			() => app.request("/admin/referrals"),
			() => post(`/admin/referrals/${REFERRAL_ID}/approve`, {}),
			() => post(`/admin/referrals/${REFERRAL_ID}/reject`, {}),
		];
		for (const call of calls) {
			expect((await call()).status).toBe(401);
		}
		signIn(REFERRER, "user");
		for (const call of calls) {
			expect((await call()).status).toBe(403);
		}
		signIn(REFERRER, "editor");
		for (const call of calls) {
			expect((await call()).status).toBe(403);
		}
		expect(grantReferralReward).not.toHaveBeenCalled();
		expect(store.referrals[0]?.status).toBe("qualified");
		expect(auditEntries).toHaveLength(0);
	});

	it("lists referrals with both accounts for an admin", async () => {
		seedQualified();
		signIn(ADMIN, "admin");
		const response = await app.request("/admin/referrals?status=qualified");
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			due: number;
			items: Record<string, unknown>[];
			rewardsEnabled: boolean;
		};
		expect(body.rewardsEnabled).toBe(false);
		expect(body.due).toBe(1);
		expect(body.items).toHaveLength(1);
		expect(body.items[0]).toMatchObject({
			id: REFERRAL_ID,
			status: "qualified",
			referrer: { id: REFERRER, email: "ada@example.com" },
			referred: { id: FRIEND, email: "maya.lin@example.com" },
			orderId: "order-1",
		});
		const none = await app.request("/admin/referrals?status=rewarded");
		expect(((await none.json()) as { items: unknown[] }).items).toEqual([]);
		const bad = await app.request("/admin/referrals?status=paid");
		expect(bad.status).toBe(400);
	});

	it("grants nothing while the switch is off", async () => {
		seedQualified();
		signIn(ADMIN, "admin");
		for (const body of [{}, { byHand: true }]) {
			const response = await post(
				`/admin/referrals/${REFERRAL_ID}/approve`,
				body
			);
			expect(response.status).toBe(409);
			expect(await response.json()).toMatchObject({ reason: "disabled" });
		}
		expect(store.referrals[0]?.status).toBe("qualified");
		expect(auditEntries).toHaveLength(0);
	});

	it("grants through the switched function and writes an audit entry", async () => {
		seedQualified();
		rewardsOn = true;
		signIn(ADMIN, "admin");
		const response = await post(`/admin/referrals/${REFERRAL_ID}/approve`, {});
		expect(response.status).toBe(200);
		expect(grantReferralReward).toHaveBeenCalledTimes(1);
		expect(grantReferralReward.mock.calls[0]).toEqual([
			REFERRAL_ID,
			{ byHand: false },
		]);
		expect(auditEntries).toEqual([
			{
				actorId: ADMIN,
				action: "referral.reward",
				targetId: REFERRAL_ID,
				meta: { byHand: false },
			},
		]);
	});

	it("refuses malformed ids and unknown fields before anything runs", async () => {
		rewardsOn = true;
		signIn(ADMIN, "admin");
		const badId = await post("/admin/referrals/not-an-id/approve", {});
		expect(badId.status).toBe(404);
		const extra = await post(`/admin/referrals/${REFERRAL_ID}/approve`, {
			referrerUserId: ADMIN,
		});
		expect(extra.status).toBe(400);
		const rejectBadId = await post("/admin/referrals/not-an-id/reject", {});
		expect(rejectBadId.status).toBe(404);
		expect(grantReferralReward).not.toHaveBeenCalled();
		expect(auditEntries).toHaveLength(0);
	});

	it("rejects a qualified referral and never a rewarded one", async () => {
		seedQualified();
		signIn(ADMIN, "admin");
		const response = await post(`/admin/referrals/${REFERRAL_ID}/reject`, {});
		expect(response.status).toBe(200);
		expect(store.referrals[0]).toMatchObject({
			status: "rejected",
			rejectedReason: "admin",
		});
		expect(auditEntries).toHaveLength(1);

		store.referrals.length = 0;
		seedQualified("rewarded");
		const again = await post(`/admin/referrals/${REFERRAL_ID}/reject`, {});
		expect(again.status).toBe(409);
		expect(store.referrals[0]?.status).toBe("rewarded");
		expect(auditEntries).toHaveLength(1);
	});
});
