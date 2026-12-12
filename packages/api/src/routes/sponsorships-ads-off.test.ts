import { afterAll, describe, expect, it, mock } from "bun:test";

const originalAdsEnabled = process.env.ADS_ENABLED;
const originalPublicAdsEnabled = process.env.NEXT_PUBLIC_ADS_ENABLED;
process.env.ADS_ENABLED = "false";
delete process.env.NEXT_PUBLIC_ADS_ENABLED;

const createSponsorship = mock((value: Record<string, unknown>) => value);
const createSponsorshipCheckout = mock(async () => ({
	url: "https://checkout.example.test/session",
}));

mock.module("@updatenight/db", () => ({
	Sponsorship: { countDocuments: () => 0, create: createSponsorship },
}));
mock.module("@updatenight/payments", () => ({
	CheckoutNotAvailableError: class extends Error {},
	CheckoutNotConfiguredError: class extends Error {},
	createSponsorshipCheckout,
}));
mock.module("@updatenight/payments/sponsored-entries", () => ({
	syncSponsoredEntry: mock(async () => undefined),
}));

const { sponsorships } = await import("./sponsorships.ts");

afterAll(() => {
	for (const [key, value] of [
		["ADS_ENABLED", originalAdsEnabled],
		["NEXT_PUBLIC_ADS_ENABLED", originalPublicAdsEnabled],
	] as const) {
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	}
});

describe("sponsorship checkout with advertising switched off", () => {
	it("sells nothing", async () => {
		const response = await sponsorships.request("/checkout", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ slot: "platinum" }),
		});

		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({
			error: "Advertising is not open",
		});
		expect(createSponsorship).not.toHaveBeenCalled();
		expect(createSponsorshipCheckout).not.toHaveBeenCalled();
	});
});
