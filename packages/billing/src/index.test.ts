import { beforeEach, describe, expect, it, mock } from "bun:test";

let subscription: Record<string, unknown> | null = null;
const findOne = mock((_filter: Record<string, unknown>) => ({
	lean: async () => subscription,
}));
mock.module("@updatenight/db", () => ({ Subscription: { findOne } }));

const { assertTier, canCreateFolder, canSave, getTier } = await import(
	"./index.ts"
);

beforeEach(() => {
	subscription = null;
	findOne.mockClear();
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
			currentPeriodEnd: new Date(Date.now() + 60_000),
		};

		expect(await getTier("user-1")).toBe("pro");
	});

	it("is free after the paid period or the pack has ended", async () => {
		subscription = {
			tier: "pro",
			status: "active",
			currentPeriodEnd: new Date(Date.now() - 1000),
		};
		expect(await getTier("user-1")).toBe("free");

		subscription = {
			tier: "pro",
			status: "active",
			expiresAt: new Date(Date.now() - 1000),
		};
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
			expiresAt: new Date(Date.now() - 1000),
		};

		await expect(assertTier("user-1", "pro")).rejects.toThrow(
			"Requires pro tier. Current: free"
		);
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
});
