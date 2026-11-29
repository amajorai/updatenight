import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	setSystemTime,
} from "bun:test";

const NOW = new Date("2026-11-27T12:00:00.000Z");

let subscription: Record<string, unknown> | null = null;
const findOne = mock((_filter: Record<string, unknown>) => ({
	lean: async () => subscription,
}));
mock.module("@updatenight/db", () => ({ Subscription: { findOne } }));

const { assertTier, canCreateFolder, canSave, getTier } = await import(
	"./index.ts"
);

beforeEach(() => {
	setSystemTime(NOW);
	subscription = null;
	findOne.mockClear();
});

afterEach(() => {
	setSystemTime();
});

describe("plan of a user", () => {
	it("is free without a subscription", async () => {
		expect(await getTier("user-1")).toBe("free");
		expect(findOne).toHaveBeenCalledWith({ userId: "user-1" });
	});

	it("is the stored plan while it runs", async () => {
		subscription = {
			tier: "pro",
			status: "active",
			currentPeriodEnd: new Date(NOW.getTime() + 60_000),
		};

		expect(await getTier("user-1")).toBe("pro");
	});

	it("is free after the paid period or the pack has ended", async () => {
		subscription = {
			tier: "pro",
			status: "active",
			currentPeriodEnd: new Date(NOW.getTime() - 1000),
		};
		expect(await getTier("user-1")).toBe("free");

		subscription = {
			tier: "pro",
			status: "active",
			expiresAt: new Date(NOW.getTime() - 1000),
		};
		expect(await getTier("user-1")).toBe("free");
	});

	it("ends the plan at the exact instant the paid period ends", async () => {
		subscription = {
			tier: "pro",
			status: "active",
			currentPeriodEnd: new Date(NOW.getTime() + 1),
		};
		expect(await getTier("user-1")).toBe("pro");

		subscription = { tier: "pro", status: "active", currentPeriodEnd: NOW };
		expect(await getTier("user-1")).toBe("free");
	});

	it("is free for a canceled subscription and an unknown plan name", async () => {
		subscription = { tier: "studio", status: "canceled" };
		expect(await getTier("user-1")).toBe("free");

		subscription = { tier: "enterprise", status: "active" };
		expect(await getTier("user-1")).toBe("free");
	});

	it("refuses a paid feature to an expired plan", async () => {
		subscription = {
			tier: "team",
			status: "active",
			expiresAt: new Date(NOW.getTime() - 1000),
		};

		await expect(assertTier("user-1", "pro")).rejects.toThrow(
			"Requires pro tier. Current: free"
		);
	});
});

describe("feature gate by plan", () => {
	const order = ["free", "pro", "studio", "team", "lifetime"] as const;

	it("lets a plan use what it and every plan below it includes, and nothing above", async () => {
		for (const [held, tier] of order.entries()) {
			subscription = tier === "free" ? null : { tier, status: "active" };
			for (const [needed, minTier] of order.entries()) {
				const gate = assertTier("user-1", minTier);
				if (held >= needed) {
					await expect(gate).resolves.toBeUndefined();
				} else {
					await expect(gate).rejects.toThrow(
						`Requires ${minTier} tier. Current: ${tier}`
					);
				}
			}
		}
	});

	it("gives a canceled or unknown plan only what the free plan includes", async () => {
		for (const stored of [
			{ tier: "lifetime", status: "canceled" },
			{ tier: "team", status: "past_due" },
			{ tier: "enterprise", status: "active" },
		]) {
			subscription = stored;

			await expect(assertTier("user-1", "free")).resolves.toBeUndefined();
			await expect(assertTier("user-1", "pro")).rejects.toThrow(
				"Requires pro tier. Current: free"
			);
		}
	});
});

describe("library limits by plan", () => {
	it("never limits saves", () => {
		expect(canSave("user-1", 0)).toBe(true);
		expect(canSave("user-1", 100_000)).toBe(true);
	});

	it("lets a free account hold three folders", async () => {
		expect(await canCreateFolder("user-1", 2)).toBe(true);
		expect(await canCreateFolder("user-1", 3)).toBe(false);
	});

	it("does not limit folders on a paid plan", async () => {
		subscription = { tier: "pro", status: "active" };

		expect(await canCreateFolder("user-1", 500)).toBe(true);
	});

	it("holds an account to the free folder limit again once its plan has ended", async () => {
		subscription = {
			tier: "pro",
			status: "active",
			currentPeriodEnd: new Date(NOW.getTime() - 1000),
		};

		expect(await canCreateFolder("user-1", 2)).toBe(true);
		expect(await canCreateFolder("user-1", 3)).toBe(false);
	});
});
