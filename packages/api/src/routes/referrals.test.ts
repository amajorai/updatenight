import { beforeEach, describe, expect, it } from "bun:test";
import {
	app,
	CODE,
	DAY,
	FRIEND,
	OLD_USER,
	REFERRAL_ID,
	REFERRER,
	reserveBudget,
	resetReferralRoutes,
	signIn,
	store,
	stubs,
} from "./referrals.fixtures.ts";

const CODE_SHAPE = /^[a-hjkmnp-z2-9]{8}$/;

beforeEach(resetReferralRoutes);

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
		stubs.budgetOpen = false;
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

		stubs.discountSet = true;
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

		stubs.discountSet = true;
		stubs.rewardsOn = true;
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
