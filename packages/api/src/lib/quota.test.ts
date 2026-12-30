import { beforeEach, describe, expect, it, mock } from "bun:test";
import { TIER_QUOTAS } from "@updatenight/config";

let subscription: {
	tier?: string;
	status: string;
	currentPeriodEnd?: Date;
	expiresAt?: Date;
} | null = null;
const findOne = mock(() => ({ lean: async () => subscription }));

let organization: Record<string, unknown> | null = null;
let modifiedCount = 1;
const updateOne = mock(
	async (_filter: Record<string, unknown>, _update: unknown) => ({
		modifiedCount,
	})
);
const findOrganization = mock(async () => organization);
mock.module("@updatenight/db", () => ({
	client: {
		db: () => ({
			collection: () => ({ findOne: findOrganization, updateOne }),
		}),
	},
	Subscription: { findOne },
}));

const { consumeQuota, getQuotaUsage, getUserTier, refundQuota, weekWindow } =
	await import("./quota.ts");

// The limits a request is checked against, read from the filter of the write.
function checkedLimits(): number[] {
	const filter = updateOne.mock.calls.at(-1)?.[0] as {
		$expr: { $and: { $lt: [unknown, number] }[] };
	};
	return filter.$expr.$and.map((condition) => condition.$lt[1]);
}

beforeEach(() => {
	subscription = null;
	organization = null;
	modifiedCount = 1;
	findOne.mockClear();
	updateOne.mockClear();
	findOrganization.mockClear();
});

describe("subscription tier access", () => {
	it("grants an active plan until its expiry timestamp", async () => {
		subscription = {
			tier: "pro",
			status: "active",
			expiresAt: new Date(Date.now() + 60_000),
		};

		expect(await getUserTier("user-1")).toBe("pro");
	});

	it("expires a still-active project pack at its stored expiry", async () => {
		subscription = {
			tier: "pro",
			status: "active",
			expiresAt: new Date("2026-09-24T00:00:00.000Z"),
		};

		expect(await getUserTier("user-1")).toBe("free");
	});

	it("keeps recurring plans without a separate expiry active", async () => {
		subscription = { tier: "studio", status: "active" };

		expect(await getUserTier("user-1")).toBe("studio");
	});

	it("treats a subscription whose paid period has ended as free", async () => {
		subscription = {
			tier: "pro",
			status: "active",
			currentPeriodEnd: new Date(Date.now() - 1000),
		};

		expect(await getUserTier("user-1")).toBe("free");
	});

	it("treats canceled, past due and unknown plans as free", async () => {
		for (const stored of [
			{ tier: "pro", status: "canceled" },
			{ tier: "pro", status: "past_due" },
			{ tier: "enterprise", status: "active" },
			{ tier: "__proto__", status: "active" },
			{ status: "active" },
		]) {
			subscription = stored;
			expect(await getUserTier("user-1")).toBe("free");
		}
	});

	it("looks the subscription up by the user alone", async () => {
		await getUserTier("user-1");

		expect(findOne).toHaveBeenCalledWith({ userId: "user-1" });
	});
});

describe("giving a use back", () => {
	it("takes one off the day and off this week, never below zero", async () => {
		await refundQuota("org-1", "chat");

		expect(updateOne.mock.calls).toEqual([
			[
				{ chatWindowUsed: { $gt: 0 }, id: "org-1" },
				{ $inc: { chatWindowUsed: -1 } },
			],
			[
				{
					chatWeekReset: weekWindow(new Date()).key,
					chatWeekUsed: { $gt: 0 },
					id: "org-1",
				},
				{ $inc: { chatWeekUsed: -1 } },
			],
		]);
	});
});

describe("limits a request is checked against", () => {
	it("checks free search against the daily limit only", async () => {
		expect(await consumeQuota("org-1", "free", "search")).toEqual({
			allowed: true,
		});
		expect(checkedLimits()).toEqual([TIER_QUOTAS.free.searchPerDay]);
	});

	it("checks free chat against the weekly trial only", async () => {
		await consumeQuota("org-1", "free", "chat");

		expect(checkedLimits()).toEqual([TIER_QUOTAS.free.chatPerWeek]);
		expect(checkedLimits()).toEqual([5]);
	});

	it("checks paid chat against the daily and the weekly limit", async () => {
		await consumeQuota("org-1", "pro", "chat");
		expect(checkedLimits()).toEqual([60, 300]);

		await consumeQuota("org-1", "lifetime", "chat");
		expect(checkedLimits()).toEqual([60, 300]);
	});

	it("gives a plan name it does not know the free limits", async () => {
		for (const tier of ["enterprise", "", "PRO", "__proto__", "constructor"]) {
			await consumeQuota("org-1", tier, "chat");
			expect(checkedLimits()).toEqual([TIER_QUOTAS.free.chatPerWeek]);
			await consumeQuota("org-1", tier, "search");
			expect(checkedLimits()).toEqual([TIER_QUOTAS.free.searchPerDay]);
		}
	});

	it("says which limit refused a request and when to come back", async () => {
		const now = new Date();
		modifiedCount = 0;
		organization = {
			chatWindowStart: new Date(now.getTime() - 3_600_000).toISOString(),
			chatWindowUsed: 60,
			chatWeekUsed: 80,
			chatWeekReset: weekWindow(now).key,
		};
		const daily = await consumeQuota("org-1", "pro", "chat");
		expect(daily).toMatchObject({ allowed: false, reason: "daily_limit" });
		if (!daily.allowed) {
			expect(daily.retryAfterSeconds).toBeGreaterThan(22 * 3600);
			expect(daily.retryAfterSeconds).toBeLessThanOrEqual(23 * 3600);
		}

		organization = { ...organization, chatWeekUsed: 300 };
		const weekly = await consumeQuota("org-1", "pro", "chat");
		expect(weekly).toMatchObject({ allowed: false, reason: "weekly_limit" });
		if (!weekly.allowed) {
			expect(weekly.retryAfterSeconds).toBeGreaterThan(0);
			expect(weekly.retryAfterSeconds).toBeLessThanOrEqual(7 * 86_400);
		}
	});

	it("refuses an account whose counter document is missing", async () => {
		modifiedCount = 0;
		organization = null;

		expect(await consumeQuota("missing", "pro", "search")).toMatchObject({
			allowed: false,
		});
	});
});

describe("week window", () => {
	// The form the counters were written with before the limits changed.
	function legacyWeekKey(now: Date): string {
		const jan1 = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
		const dayOfYear =
			Math.ceil((now.getTime() - jan1.getTime()) / 86_400_000) + 1;
		const weekNum = Math.ceil(dayOfYear / 7);
		return `${now.getUTCFullYear()}-W${weekNum.toString().padStart(2, "0")}`;
	}

	it("keeps the stored week key and ends when the key changes", () => {
		for (const iso of [
			"2026-01-01T00:00:01.000Z",
			"2026-01-06T23:59:59.000Z",
			"2026-01-07T00:00:01.000Z",
			"2026-06-15T12:34:56.000Z",
			"2026-11-27T17:00:00.000Z",
			"2026-12-31T23:59:59.000Z",
			"2028-02-29T08:00:00.000Z",
		]) {
			const now = new Date(iso);
			const week = weekWindow(now);
			expect(week.key).toBe(legacyWeekKey(now));
			expect(week.endsAt.getTime()).toBeGreaterThan(now.getTime());
			expect(week.endsAt.getTime() - now.getTime()).toBeLessThanOrEqual(
				7 * 86_400_000
			);
			expect(weekWindow(new Date(week.endsAt.getTime() - 1000)).key).toBe(
				week.key
			);
			expect(weekWindow(new Date(week.endsAt.getTime() + 1000)).key).not.toBe(
				week.key
			);
		}
	});
});

describe("account usage", () => {
	it("reports the weekly trial as the chat limit of a free account", async () => {
		const now = new Date();
		organization = {
			chatWeekUsed: 2,
			chatWeekReset: weekWindow(now).key,
			searchWindowStart: now.toISOString(),
			searchWindowUsed: 7,
		};

		expect(await getQuotaUsage("org-1", "free")).toMatchObject({
			searchWindowUsed: 7,
			searchWindowLimit: 300,
			searchWindowHours: 24,
			chatWindowUsed: 2,
			chatWindowLimit: 5,
			chatWindowHours: 168,
			chatDayLimit: null,
			chatWeekUsed: 2,
			chatWeekLimit: 5,
		});
	});

	it("reports the daily and the weekly chat limit of a paid account", async () => {
		const now = new Date();
		organization = {
			chatWindowStart: now.toISOString(),
			chatWindowUsed: 12,
			chatWeekUsed: 40,
			chatWeekReset: weekWindow(now).key,
		};

		expect(await getQuotaUsage("org-1", "pro")).toMatchObject({
			searchWindowLimit: 2000,
			chatWindowUsed: 12,
			chatWindowLimit: 60,
			chatWindowHours: 24,
			chatDayUsed: 12,
			chatDayLimit: 60,
			chatWeekUsed: 40,
			chatWeekLimit: 300,
		});
	});

	it("reports the free limits for a plan name it does not know", async () => {
		expect(await getQuotaUsage("org-1", "enterprise")).toMatchObject({
			searchWindowLimit: 300,
			chatWindowLimit: 5,
			chatWeekLimit: 5,
		});
	});
});
