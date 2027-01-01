import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

const originalCorsOrigin = process.env.CORS_ORIGIN;
// The plans are sold only while advertising is switched on
// (sponsorships-ads-off.test.ts covers it switched off).
process.env.ADS_ENABLED = "true";
const ENTRY_ID = "a".repeat(24);
const HOLDER_CODE = /^[0-9a-f]{64}$/;
// Running sponsorships per slot, and per slot and kind ("starter:tool").
const activeCount: Record<string, number> = {};
// Checkouts of other buyers that are not paid yet.
let heldCount = 0;
let createdSponsorship: Record<string, unknown> | null = null;
let onboardedSponsorship: Record<string, unknown> | null = null;
let activeSponsorships: Record<string, unknown>[] = [];
let publishedEntry: Record<string, unknown> | null = null;

const countDocuments = mock((filter: Record<string, unknown>) => {
	if (filter.status === "pending") {
		return heldCount;
	}
	const key = filter.kind ? `${filter.slot}:${filter.kind}` : `${filter.slot}`;
	return activeCount[key] ?? 0;
});
const createSponsorship = mock((value: Record<string, unknown>) => {
	createdSponsorship = value;
	return value;
});
const deleteSponsorship = mock((_filter: Record<string, unknown>) => ({
	deletedCount: 1,
}));
const findSponsorship = mock(() => onboardedSponsorship);
const updateSponsorship = mock(
	(filter: Record<string, unknown>, update: Record<string, unknown>) => ({
		filter,
		update,
	})
);
const findActiveSponsorships = mock(
	(_filter: Record<string, unknown>, _projection: Record<string, number>) => ({
		lean: async () => activeSponsorships,
	})
);
const findEntry = mock((_filter: Record<string, unknown>) => ({
	select: () => ({ lean: async () => publishedEntry }),
}));
class CheckoutNotConfiguredError extends Error {}
class CheckoutNotAvailableError extends Error {}
const createSponsorshipCheckout = mock(
	async (_slot: string, _token: string, _successUrl: string) => ({
		url: "https://checkout.example.test/session",
	})
);
const syncSponsoredEntry = mock(async (_entryId: unknown) => undefined);
// Stands in for the Mongo budget counters behind public write admission.
const reserveBudget = mock(async () => ({
	modifiedCount: 1,
	upsertedCount: 0,
}));
const createIndex = mock(async () => "index");
const budgetCollection = { createIndex, updateOne: reserveBudget };
const connectMongo = mock(async () => ({
	connection: {
		getClient: () => ({
			db: () => ({ collection: () => budgetCollection }),
		}),
	},
}));

mock.module("@updatenight/db", () => ({
	connectMongo,
	Entry: { findOne: findEntry },
	Sponsorship: {
		countDocuments,
		create: createSponsorship,
		deleteOne: deleteSponsorship,
		find: findActiveSponsorships,
		findOne: findSponsorship,
		findOneAndUpdate: updateSponsorship,
	},
	View: { collection: { createIndex } },
}));
mock.module("@updatenight/payments", () => ({
	CheckoutNotAvailableError,
	CheckoutNotConfiguredError,
	createSponsorshipCheckout,
}));
mock.module("@updatenight/payments/sponsored-entries", () => ({
	syncSponsoredEntry,
}));

const { sponsorships } = await import("./sponsorships.ts");

beforeEach(() => {
	process.env.CORS_ORIGIN = "https://updatenight.example.test";
	for (const key of Object.keys(activeCount)) {
		delete activeCount[key];
	}
	heldCount = 0;
	createdSponsorship = null;
	onboardedSponsorship = null;
	activeSponsorships = [];
	publishedEntry = null;
	countDocuments.mockClear();
	createSponsorship.mockClear();
	deleteSponsorship.mockClear();
	findSponsorship.mockClear();
	updateSponsorship.mockClear();
	findActiveSponsorships.mockClear();
	findEntry.mockClear();
	createSponsorshipCheckout.mockClear();
	createSponsorshipCheckout.mockImplementation(async () => ({
		url: "https://checkout.example.test/session",
	}));
	syncSponsoredEntry.mockClear();
	reserveBudget.mockClear();
	reserveBudget.mockImplementation(async () => ({
		modifiedCount: 1,
		upsertedCount: 0,
	}));
});

afterEach(() => {
	if (originalCorsOrigin === undefined) {
		delete process.env.CORS_ORIGIN;
	} else {
		process.env.CORS_ORIGIN = originalCorsOrigin;
	}
	mock.clearAllMocks();
});

function post(path: string, body: unknown): Response | Promise<Response> {
	return sponsorships.request(path, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: typeof body === "string" ? body : JSON.stringify(body),
	});
}

describe("sponsorship workflows", () => {
	it("reports current active counts and availability for each placement", async () => {
		activeCount.starter = 6;
		activeCount["starter:tool"] = 5;
		activeCount["starter:skill"] = 1;
		activeCount.newsletter = 1;
		activeCount.platinum = 1;

		const response = await sponsorships.request("/slots");
		const result = (await response.json()) as Record<
			string,
			Record<string, unknown>
		>;

		expect(response.status).toBe(200);
		expect(result).toMatchObject({
			starter: {
				name: "Category sponsor",
				perKind: true,
				hidden: false,
				activeCount: 6,
				maxSlots: 5,
				// Slots are counted per kind: tools are full, skills are not.
				available: true,
				byKind: {
					tool: { activeCount: 5, available: false },
					skill: { activeCount: 1, available: true },
					mcp: { activeCount: 0, available: true },
				},
			},
			// Not for sale, whatever is free.
			newsletter: { hidden: true, activeCount: 1, available: false },
			platinum: {
				name: "Homepage sponsor",
				activeCount: 1,
				maxSlots: 1,
				available: false,
			},
			spotlight: {
				name: "Featured listing",
				activeCount: 0,
				maxSlots: null,
				available: true,
			},
		});
		expect(result.platinum).not.toHaveProperty("byKind");
	});

	it("rejects unknown tiers before creating a sponsorship", async () => {
		for (const body of [
			{ slot: "unknown" },
			{ slot: "__proto__" },
			{},
			"not json",
			{ slot: "starter", kind: "everything" },
		]) {
			const response = await post("/checkout", body);

			expect(response.status).toBe(400);
			expect(await response.json()).toEqual({ error: "Invalid slot" });
		}
		expect(createSponsorship).not.toHaveBeenCalled();
		expect(createSponsorshipCheckout).not.toHaveBeenCalled();
	});

	it("does not sell the hidden newsletter placement", async () => {
		const response = await post("/checkout", { slot: "newsletter" });

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({
			error: "This placement is not for sale.",
		});
		expect(createSponsorship).not.toHaveBeenCalled();
		expect(createSponsorshipCheckout).not.toHaveBeenCalled();
	});

	it("needs the kind for a placement that is sold per kind", async () => {
		const response = await post("/checkout", { slot: "starter" });

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({
			error: "Choose the kind of entry this placement is for.",
		});
		expect(createSponsorship).not.toHaveBeenCalled();
	});

	it("sells each placement on the advertise pages, with every kind the page offers", async () => {
		const { SPONSOR_KINDS, SPONSOR_PLANS, sponsorCheckoutBody } = await import(
			"@updatenight/config/sponsor-plans"
		);
		const { CATALOG_ENTRY_KINDS } = await import("@updatenight/types/entry");
		expect([...SPONSOR_KINDS].sort()).toEqual([...CATALOG_ENTRY_KINDS].sort());

		for (const plan of SPONSOR_PLANS) {
			for (const kind of plan.perKind ? SPONSOR_KINDS : [undefined]) {
				const response = await post(
					"/checkout",
					sponsorCheckoutBody(plan.slot, kind)
				);
				expect(response.status).toBe(200);
				expect(await response.json()).toEqual({
					url: "https://checkout.example.test/session",
				});
				expect(createdSponsorship).toEqual(
					expect.objectContaining({
						slot: plan.slot,
						status: "pending",
						...(kind ? { kind } : {}),
					})
				);
			}
		}
	});

	it("blocks checkout when all placements of that kind are occupied, and only of that kind", async () => {
		activeCount["starter:tool"] = 5;
		const full = await post("/checkout", { slot: "starter", kind: "tool" });

		expect(full.status).toBe(409);
		expect(await full.json()).toEqual({
			error: "No slots available for this tier",
		});
		expect(createSponsorship).not.toHaveBeenCalled();
		expect(createSponsorshipCheckout).not.toHaveBeenCalled();

		const free = await post("/checkout", { slot: "starter", kind: "skill" });
		expect(free.status).toBe(200);

		activeCount.platinum = 1;
		const homepage = await post("/checkout", { slot: "platinum" });
		expect(homepage.status).toBe(409);
	});

	it("does not sell the last place twice while somebody else pays for it", async () => {
		activeCount["starter:tool"] = 4;
		heldCount = 1;
		const taken = await post("/checkout", { slot: "starter", kind: "tool" });
		expect(taken.status).toBe(409);
		expect(await taken.json()).toEqual({
			error:
				"Somebody else is paying for the last place right now. Try again in half an hour.",
		});
		expect(createSponsorship).not.toHaveBeenCalled();
		const held = countDocuments.mock.calls
			.map(([filter]) => filter)
			.find((filter) => filter.status === "pending");
		expect(held).toMatchObject({ slot: "starter", kind: "tool" });
		const since = (held?.createdAt as { $gt: Date }).$gt.getTime();
		expect(Date.now() - since).toBeGreaterThanOrEqual(30 * 60 * 1000);

		activeCount["starter:tool"] = 3;
		const free = await post("/checkout", { slot: "starter", kind: "tool" });
		expect(free.status).toBe(200);
		// The buyer's own checkout is not counted against them.
		expect(held?.heldBy).toEqual({
			$exists: true,
			$ne: createdSponsorship?.heldBy,
		});
	});

	it("refuses a buyer who takes the last place at the same moment as somebody else", async () => {
		activeCount["starter:tool"] = 4;
		// Free when counted, held by another buyer once the own row is stored.
		createSponsorship.mockImplementationOnce((value) => {
			heldCount = 1;
			createdSponsorship = value;
			return value;
		});
		const response = await post("/checkout", { slot: "starter", kind: "tool" });

		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({
			error:
				"Somebody else started to pay for the last place at the same moment. Try again.",
		});
		expect(createSponsorshipCheckout).not.toHaveBeenCalled();
		// Their own hold goes again, so the place is free for the next try.
		expect(deleteSponsorship).toHaveBeenCalledWith({
			onboardToken: createdSponsorship?.onboardToken,
			status: "pending",
		});
	});

	it("creates a pending sponsorship and a return URL with its onboarding token", async () => {
		const response = await post("/checkout", {
			slot: "starter",
			kind: "tool",
			// None of this is read.
			status: "active",
			productId: "cheaper-product",
			price: 1,
			endsAt: "2099-01-01T00:00:00.000Z",
			entryId: ENTRY_ID,
		});
		const body = await response.json();
		const createdToken = createdSponsorship?.onboardToken;

		expect(response.status).toBe(200);
		expect(body).toEqual({ url: "https://checkout.example.test/session" });
		expect(createdSponsorship).toEqual({
			slot: "starter",
			kind: "tool",
			status: "pending",
			onboardToken: createdToken,
			heldBy: expect.stringMatching(HOLDER_CODE),
		});
		expect(typeof createdToken).toBe("string");
		expect(createSponsorshipCheckout).toHaveBeenCalledWith(
			"starter",
			createdToken,
			`https://updatenight.example.test/sponsorships/onboard?token=${createdToken}`
		);
	});

	it("stores no kind for a placement that is not sold per kind", async () => {
		const response = await post("/checkout", {
			slot: "spotlight",
			kind: "tool",
		});

		expect(response.status).toBe(200);
		expect(createdSponsorship).toEqual({
			slot: "spotlight",
			status: "pending",
			onboardToken: createdSponsorship?.onboardToken,
		});
	});

	it("answers 429 without storing anything once the checkout budget is spent", async () => {
		reserveBudget.mockImplementation(async () => ({
			modifiedCount: 0,
			upsertedCount: 0,
		}));
		const response = await post("/checkout", { slot: "platinum" });

		expect(response.status).toBe(429);
		expect(createSponsorship).not.toHaveBeenCalled();
		expect(createSponsorshipCheckout).not.toHaveBeenCalled();
	});

	it("answers 503 without a product id, names no setting and leaves no waiting row behind", async () => {
		createSponsorshipCheckout.mockImplementation(() =>
			Promise.reject(
				new CheckoutNotConfiguredError("POLAR_PRODUCT_SPONSOR_PLATINUM")
			)
		);
		const response = await post("/checkout", { slot: "platinum" });
		const body = await response.json();

		expect(response.status).toBe(503);
		expect(body).toEqual({
			error: "Checkout is not configured for this placement.",
			reason: "not_configured",
		});
		expect(JSON.stringify(body)).not.toContain("POLAR");
		expect(deleteSponsorship).toHaveBeenCalledWith({
			onboardToken: createdSponsorship?.onboardToken,
			status: "pending",
		});
	});

	it("does not pass a provider error text on to the caller", async () => {
		createSponsorshipCheckout.mockImplementation(() =>
			Promise.reject(new Error("Polar said: token polar_oat_secret is invalid"))
		);
		const response = await post("/checkout", { slot: "platinum" });

		expect(response.status).toBe(502);
		expect(await response.json()).toEqual({ error: "Checkout failed" });
	});
});

describe("active sponsorship cards", () => {
	it("returns only active, unexpired sponsorship cards", async () => {
		activeSponsorships = [{ companyName: "Vector Co", slot: "starter" }];
		const response = await sponsorships.request("/active");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(activeSponsorships);
		expect(findActiveSponsorships).toHaveBeenCalledWith(
			{ status: "active", endsAt: { $gt: expect.any(Date) } },
			{
				slot: 1,
				kind: 1,
				companyName: 1,
				websiteUrl: 1,
				logoUrl: 1,
				ctaText: 1,
				ctaUrl: 1,
				adCopy: 1,
				entryId: 1,
				startsAt: 1,
				endsAt: 1,
			}
		);
	});
});
