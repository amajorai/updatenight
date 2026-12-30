import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
} from "bun:test";
import { setRows } from "../../test-fixtures/set-rows.ts";
import {
	app,
	CAMPAIGN,
	CheckoutNotConfiguredError,
	CONTACT,
	contactRow,
	createDealSlotCheckout,
	DAY,
	DEAL,
	deals,
	END,
	expectNothingSecretLogged,
	formToken,
	OTHER_CAMPAIGN,
	OTHER_CAMPAIGN_DEAL,
	OTHER_MERCHANT_DEAL,
	post,
	reads,
	resetDealsOwner,
	restoreDealsOwner,
	sponsorships,
	stubs,
	syncSponsoredEntry,
	tampered,
	unsubscribeToken,
	writesTo,
} from "./deals-owner.fixtures.ts";
import type { Row } from "./deals-owner.memory.fixtures.ts";

beforeEach(resetDealsOwner);
afterEach(expectNothingSecretLogged);
afterAll(restoreDealsOwner);

function checkout(body: Row) {
	return post("/sponsorships/checkout", body);
}

describe("featured checkout", () => {
	it("is off by default, also for a valid link", async () => {
		for (const value of ["", "1", "TRUE", "yes", "on"]) {
			process.env.DEALS_CHECKOUT_ENABLED = value;
			const response = await checkout({
				slot: "deal-featured",
				token: formToken(),
				dealId: DEAL,
			});
			expect(response.status).toBe(503);
			expect(((await response.json()) as Row).reason).toBe("disabled");
		}
		expect(createDealSlotCheckout).not.toHaveBeenCalled();
		expect(sponsorships).toEqual([]);
		expect(reads).toEqual([]);
	});

	describe("switched on", () => {
		beforeEach(() => {
			process.env.DEALS_CHECKOUT_ENABLED = "true";
		});

		it("offers the slots in the form context with the configured prices", async () => {
			const response = await post("/deals/submit/context", {
				token: formToken(),
			});
			const body = (await response.json()) as { slots: Row[] };
			expect(body.slots).toEqual([
				{
					slot: "deal-featured",
					name: "Featured deal",
					priceUsd: 29,
					per: "campaign",
				},
				{
					slot: "deal-hero",
					name: "Campaign hero",
					priceUsd: 199,
					per: "campaign",
				},
				{ slot: "deal-pass", name: "Deal Pass", priceUsd: 99, per: "year" },
			]);
		});

		it("needs a valid form link", async () => {
			for (const token of [
				undefined,
				"",
				tampered(formToken()),
				unsubscribeToken(),
				formToken(CONTACT, CAMPAIGN, new Date(Date.now() - 1000)),
			]) {
				const response = await checkout({
					slot: "deal-featured",
					token,
					dealId: DEAL,
				});
				expect([400, 401, 410]).toContain(response.status);
			}
			expect(createDealSlotCheckout).not.toHaveBeenCalled();
			expect(sponsorships).toEqual([]);
		});

		it("starts the checkout for the merchant's own deal, with no price from the request", async () => {
			const response = await checkout({
				slot: "deal-featured",
				token: formToken(),
				dealId: DEAL,
				price: 1,
				priceUsd: 1,
				amount: 1,
				productId: "prod_cheap",
				discountId: "disc_100",
				campaignId: OTHER_CAMPAIGN,
				merchantUrl: "https://other.example/",
				successUrl: "https://evil.example/",
			});
			expect(response.status).toBe(200);
			expect(await response.json()).toEqual({
				url: "https://checkout.example.test/deal-slot",
			});
			expect(sponsorships).toHaveLength(1);
			const [row] = sponsorships;
			expect(row).toMatchObject({
				slot: "deal-featured",
				status: "pending",
				dealId: DEAL,
				campaignId: CAMPAIGN,
				merchantContactId: CONTACT,
				merchantUrl: "https://www.acme.com/",
				countries: ["SG"],
			});
			expect(createDealSlotCheckout).toHaveBeenCalledTimes(1);
			const [slot, key, successUrl] =
				createDealSlotCheckout.mock.calls[0] ?? [];
			expect(slot).toBe("deal-featured");
			expect(key).toBe(row?.onboardToken as string);
			// The buyer comes back without the form token and without the key.
			expect(successUrl).toBe(
				"https://updatenight.example.test/deals/submit?paid=1"
			);
			expect(createDealSlotCheckout.mock.calls[0]).toHaveLength(3);
		});

		it("answers a deal of another merchant or campaign as not found", async () => {
			for (const dealId of [
				OTHER_MERCHANT_DEAL,
				OTHER_CAMPAIGN_DEAL,
				"d0000000000000000000dead",
			]) {
				const response = await checkout({
					slot: "deal-featured",
					token: formToken(),
					dealId,
				});
				expect(response.status).toBe(404);
			}
			const withoutDeal = await checkout({
				slot: "deal-hero",
				token: formToken(),
			});
			expect(withoutDeal.status).toBe(400);
			expect(createDealSlotCheckout).not.toHaveBeenCalled();
			expect(sponsorships).toEqual([]);
		});

		it("refuses a position the deal already has, and an expired or rejected deal", async () => {
			const [deal] = deals;
			if (!deal) {
				throw new Error("fixture");
			}
			deal.featured = "featured";
			expect(
				(
					await checkout({
						slot: "deal-featured",
						token: formToken(),
						dealId: DEAL,
					})
				).status
			).toBe(409);
			deal.featured = "none";
			deal.status = "expired";
			expect(
				(
					await checkout({
						slot: "deal-featured",
						token: formToken(),
						dealId: DEAL,
					})
				).status
			).toBe(409);
			deal.status = "draft";
			deal.rejectedAt = new Date();
			expect(
				(
					await checkout({
						slot: "deal-hero",
						token: formToken(),
						dealId: DEAL,
					})
				).status
			).toBe(409);
			expect(sponsorships).toEqual([]);
		});

		it("refuses a hero when the country has three, counting started checkouts", async () => {
			const hero = (status: string, extra: Row = {}) => ({
				_id: `9${String(stubs.nextId++).padStart(23, "0")}`,
				slot: "deal-hero",
				campaignId: CAMPAIGN,
				countries: ["SG"],
				status,
				createdAt: new Date(),
				...extra,
			});
			setRows(sponsorships, [hero("active"), hero("active"), hero("pending")]);
			const full = await checkout({
				slot: "deal-hero",
				token: formToken(),
				dealId: DEAL,
			});
			expect(full.status).toBe(409);
			expect(((await full.json()) as Row).reason).toBe("full");
			expect(createDealSlotCheckout).not.toHaveBeenCalled();

			// A checkout that was started long ago and never paid holds nothing,
			// and neither does a paid one that could not be given a slot.
			setRows(sponsorships, [
				hero("active"),
				hero("active"),
				hero("pending", { createdAt: new Date(Date.now() - 2 * 3_600_000) }),
				hero("active", { dealNote: "Paid, but the hero spots were full." }),
				hero("active", { campaignId: OTHER_CAMPAIGN }),
				hero("active", { countries: ["MY"] }),
			]);
			const free = await checkout({
				slot: "deal-hero",
				token: formToken(),
				dealId: DEAL,
			});
			expect(free.status).toBe(200);
		});

		it("sells a Deal Pass without a deal, once", async () => {
			const first = await checkout({ slot: "deal-pass", token: formToken() });
			expect(first.status).toBe(200);
			expect(sponsorships[0]).toMatchObject({
				slot: "deal-pass",
				merchantContactId: CONTACT,
				campaignId: CAMPAIGN,
			});
			expect(sponsorships[0]?.dealId).toBeUndefined();
			contactRow().dealPassUntil = new Date(Date.now() + 30 * DAY);
			const second = await checkout({ slot: "deal-pass", token: formToken() });
			expect(second.status).toBe(409);
		});

		it("removes the waiting row when no checkout could be started", async () => {
			stubs.checkoutError = new CheckoutNotConfiguredError("no product");
			const response = await checkout({
				slot: "deal-featured",
				token: formToken(),
				dealId: DEAL,
			});
			expect(response.status).toBe(503);
			expect(((await response.json()) as Row).reason).toBe("not_configured");
			expect(sponsorships).toEqual([]);
			stubs.checkoutError = new Error("Polar is down");
			expect(
				(
					await checkout({
						slot: "deal-featured",
						token: formToken(),
						dealId: DEAL,
					})
				).status
			).toBe(502);
			expect(sponsorships).toEqual([]);
		});
	});

	it("the key of a deal slot row opens no sponsorship setup", async () => {
		setRows(sponsorships, [
			{
				_id: "900000000000000000000001",
				slot: "deal-featured",
				status: "active",
				onboardToken: "deal-slot-key",
				dealId: DEAL,
			},
		]);
		const response = await post("/sponsorships/onboard", {
			token: "deal-slot-key",
			companyName: "Acme",
			entryId: "e".repeat(24),
		});
		expect(response.status).toBe(404);
		expect(writesTo("Sponsorship")).toEqual([]);
		expect(syncSponsoredEntry).not.toHaveBeenCalled();
	});

	it("keeps deal slot rows out of the public sponsor list", async () => {
		setRows(sponsorships, [
			{ _id: "1", slot: "spotlight", status: "active", endsAt: END },
			{ _id: "2", slot: "deal-hero", status: "active", endsAt: END },
			{ _id: "3", slot: "deal-pass", status: "active", endsAt: END },
		]);
		const response = await app.request("/sponsorships/active");
		const rows = (await response.json()) as Row[];
		expect(rows.map((row) => row.slot)).toEqual(["spotlight"]);
	});
});
