import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

const originalCorsOrigin = process.env.CORS_ORIGIN;
const activeCountBySlot: Record<string, number> = {};
let createdSponsorship: Record<string, unknown> | null = null;
let onboardedSponsorship: Record<string, unknown> | null = null;
let activeSponsorships: Record<string, unknown>[] = [];

const countDocuments = mock(
	(filter: Record<string, unknown>) =>
		activeCountBySlot[String(filter.slot)] ?? 0
);
const createSponsorship = mock((value: Record<string, unknown>) => {
	createdSponsorship = value;
	return value;
});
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
const createSponsorshipCheckout = mock(
	(_slot: string, _token: string, _successUrl: string) => ({
		url: "https://checkout.example.test/session",
	})
);

mock.module("@updatenight/db", () => ({
	Sponsorship: {
		countDocuments,
		create: createSponsorship,
		find: findActiveSponsorships,
		findOne: findSponsorship,
		findOneAndUpdate: updateSponsorship,
	},
}));
mock.module("@updatenight/payments", () => ({ createSponsorshipCheckout }));

const { sponsorships } = await import("./sponsorships.ts");

beforeEach(() => {
	process.env.CORS_ORIGIN = "https://updatenight.example.test";
	for (const slot of Object.keys(activeCountBySlot)) {
		delete activeCountBySlot[slot];
	}
	createdSponsorship = null;
	onboardedSponsorship = null;
	activeSponsorships = [];
	countDocuments.mockClear();
	createSponsorship.mockClear();
	findSponsorship.mockClear();
	updateSponsorship.mockClear();
	findActiveSponsorships.mockClear();
	createSponsorshipCheckout.mockClear();
});

afterEach(() => {
	if (originalCorsOrigin === undefined) {
		delete process.env.CORS_ORIGIN;
	} else {
		process.env.CORS_ORIGIN = originalCorsOrigin;
	}
	mock.clearAllMocks();
});

function jsonBody(value: unknown): string {
	return JSON.stringify(value);
}

describe("sponsorship workflows", () => {
	it("reports current active counts and availability for each placement", async () => {
		activeCountBySlot.starter = 4;
		activeCountBySlot.newsletter = 3;
		activeCountBySlot.platinum = 1;

		const response = await sponsorships.request("/slots");
		const result = await response.json();

		expect(response.status).toBe(200);
		expect(result).toMatchObject({
			starter: { activeCount: 4, maxSlots: 5, available: true },
			newsletter: { activeCount: 3, maxSlots: 3, available: false },
			platinum: { activeCount: 1, maxSlots: 1, available: false },
			spotlight: { activeCount: 0, maxSlots: null, available: true },
		});
		expect(countDocuments).toHaveBeenCalledTimes(4);
	});

	it("rejects unknown tiers before creating a sponsorship", async () => {
		const response = await sponsorships.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({ slot: "unknown" }),
		});

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: "Invalid slot" });
		expect(createSponsorship).not.toHaveBeenCalled();
		expect(createSponsorshipCheckout).not.toHaveBeenCalled();
	});

	it("blocks checkout when all placements of a limited tier are occupied", async () => {
		activeCountBySlot.starter = 5;
		const response = await sponsorships.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({ slot: "starter" }),
		});

		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({
			error: "No slots available for this tier",
		});
		expect(createSponsorship).not.toHaveBeenCalled();
		expect(createSponsorshipCheckout).not.toHaveBeenCalled();
	});

	it("creates a pending sponsorship and a return URL with its onboarding token", async () => {
		const response = await sponsorships.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({ slot: "starter" }),
		});
		const body = await response.json();
		const createdToken = createdSponsorship?.onboardToken;

		expect(response.status).toBe(200);
		expect(body).toEqual({ url: "https://checkout.example.test/session" });
		expect(createdSponsorship).toMatchObject({
			slot: "starter",
			status: "pending",
		});
		expect(typeof createdToken).toBe("string");
		expect(createSponsorshipCheckout).toHaveBeenCalledWith(
			"starter",
			createdToken,
			`https://updatenight.example.test/sponsorships/onboard?token=${createdToken}`
		);
	});

	it("saves onboarding details only for a valid checkout token", async () => {
		onboardedSponsorship = { onboardToken: "onboard-1", slot: "starter" };
		const response = await sponsorships.request("/onboard", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: jsonBody({
				token: "onboard-1",
				companyName: "Vector Co",
				websiteUrl: "https://vector.example.test",
				ctaText: "Try it",
				ctaUrl: "https://vector.example.test/start",
			}),
		});

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(findSponsorship).toHaveBeenCalledWith({ onboardToken: "onboard-1" });
		expect(updateSponsorship).toHaveBeenCalledWith(
			{ onboardToken: "onboard-1" },
			{
				companyName: "Vector Co",
				websiteUrl: "https://vector.example.test",
				ctaText: "Try it",
				ctaUrl: "https://vector.example.test/start",
			}
		);
	});

	it("returns only active, unexpired sponsorship cards", async () => {
		activeSponsorships = [{ companyName: "Vector Co", slot: "starter" }];
		const response = await sponsorships.request("/active");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(activeSponsorships);
		expect(findActiveSponsorships).toHaveBeenCalledWith(
			{ status: "active", endsAt: { $gt: expect.any(Date) } },
			{
				slot: 1,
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
