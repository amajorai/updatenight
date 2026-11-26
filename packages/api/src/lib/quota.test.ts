import { beforeEach, describe, expect, it, mock } from "bun:test";

let subscription: {
	tier: string;
	status: string;
	currentPeriodEnd?: Date;
	expiresAt?: Date;
} | null = null;
const findOne = mock(() => ({ lean: async () => subscription }));
mock.module("@updatenight/db", () => ({
	client: { db: () => ({}) },
	Subscription: { findOne },
}));

const { getUserTier } = await import("./quota.ts");

beforeEach(() => {
	subscription = null;
	findOne.mockClear();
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
});
