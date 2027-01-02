import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

// What the setup form after checkout is told about its link
// (sponsorships-onboard.test.ts covers saving the form).
const ENTRY_ID = "a".repeat(24);
let row: Record<string, unknown> | null = null;
let publishedEntry: Record<string, unknown> | null = null;

const selectRow = mock((_fields: Record<string, unknown>) => ({
	lean: async () => row,
}));
const findSponsorship = mock((_filter: Record<string, unknown>) => ({
	select: selectRow,
}));
const findEntry = mock((_filter: Record<string, unknown>) => ({
	select: () => ({ lean: async () => publishedEntry }),
}));

mock.module("@updatenight/db", () => ({
	Entry: { findOne: findEntry },
	Sponsorship: { findOne: findSponsorship },
}));

const { sponsorshipSetup } = await import("./sponsorship-setup.ts");

beforeEach(() => {
	row = null;
	publishedEntry = null;
});

afterEach(() => {
	mock.clearAllMocks();
});

function setup(token: string): Response | Promise<Response> {
	return sponsorshipSetup.request(
		`/onboard?token=${encodeURIComponent(token)}`
	);
}

describe("the setup form's link", () => {
	it("tells the placement and its kind, and nothing of the buyer", async () => {
		row = {
			_id: "c".repeat(24),
			slot: "starter",
			kind: "mcp",
			status: "active",
			buyerEmail: "buyer@vector.example.test",
			polarOrderId: "order-1",
			polarSubscriptionId: "subscription-1",
			onboardToken: "onboard-1",
		};
		const response = await setup("onboard-1");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			slot: "starter",
			kind: "mcp",
			entry: null,
			saved: {},
		});
		expect(response.headers.get("cache-control")).toBe("private, no-store");
		expect(findSponsorship).toHaveBeenCalledWith({ onboardToken: "onboard-1" });
		expect(Object.keys(selectRow.mock.calls[0]?.[0] ?? {}).sort()).toEqual([
			"adCopy",
			"companyName",
			"ctaText",
			"ctaUrl",
			"entryId",
			"kind",
			"logoUrl",
			"slot",
			"status",
			"websiteUrl",
		]);
		expect(findEntry).not.toHaveBeenCalled();
	});

	it("tells the tool that is linked already, while it is published", async () => {
		row = { slot: "spotlight", status: "active", entryId: ENTRY_ID };
		publishedEntry = {
			_id: ENTRY_ID,
			kind: "tool",
			name: "Vector",
			slug: "vector",
		};
		expect(await (await setup("onboard-1")).json()).toEqual({
			slot: "spotlight",
			kind: null,
			entry: { id: ENTRY_ID, kind: "tool", name: "Vector", slug: "vector" },
			saved: {},
		});
		expect(findEntry).toHaveBeenCalledWith({
			_id: ENTRY_ID,
			status: "published",
		});

		publishedEntry = null;
		expect(await (await setup("onboard-1")).json()).toEqual({
			slot: "spotlight",
			kind: null,
			entry: null,
			saved: {},
		});
	});

	it("gives the sponsor the details back that were saved before", async () => {
		row = {
			slot: "platinum",
			status: "active",
			adCopy: "",
			buyerEmail: "buyer@vector.example.test",
			companyName: "Vector Co",
			websiteUrl: "https://vector.example.test",
		};
		expect(await (await setup("onboard-1")).json()).toEqual({
			slot: "platinum",
			kind: null,
			entry: null,
			saved: {
				companyName: "Vector Co",
				websiteUrl: "https://vector.example.test",
			},
		});
	});

	it("opens before the payment has arrived", async () => {
		row = { slot: "spotlight", status: "pending" };
		expect((await setup("onboard-1")).status).toBe(200);
	});

	it("knows no other link, and no deal slot", async () => {
		expect((await sponsorshipSetup.request("/onboard")).status).toBe(400);
		expect((await setup("guessed")).status).toBe(404);

		const { DEAL_SLOTS } = await import("@updatenight/config");
		expect(DEAL_SLOTS.length).toBeGreaterThan(0);
		for (const slot of DEAL_SLOTS) {
			row = { slot, status: "active" };
			const response = await setup("onboard-1");
			expect(response.status).toBe(404);
			expect(await response.json()).toEqual({ error: "Invalid token" });
		}

		findSponsorship.mockClear();
		expect((await setup("x".repeat(201))).status).toBe(404);
		expect(findSponsorship).not.toHaveBeenCalled();
	});

	it("says when the sponsorship has ended", async () => {
		for (const status of ["canceled", "expired"]) {
			row = { slot: "starter", kind: "tool", status };
			const response = await setup("onboard-1");
			expect(response.status).toBe(409);
			expect(await response.json()).toEqual({
				error: "This sponsorship has ended.",
			});
		}
	});
});
