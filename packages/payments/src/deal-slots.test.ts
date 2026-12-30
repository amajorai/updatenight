import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import {
	applyDealSlotPaid,
	applyVerifiedPolarEvent,
	CAMPAIGN_END,
	CheckoutNotAvailableError,
	CheckoutNotConfiguredError,
	CONTACT,
	checkoutCreate,
	contactRow,
	createDealSlotCheckout,
	DEAL,
	deal,
	dealRows,
	discountList,
	FEATURED_PRODUCT,
	HERO_PRODUCT,
	OTHER_DEAL,
	paidEvent,
	type Row,
	readDealTables,
	resetDealSlots,
	restoreDealSlots,
	SLOT_ROW,
	slotRow,
	writesTo,
} from "./deal-slots.fixtures.ts";

let sponsorships: Row[] = [];
let deals: Row[] = [];
let contacts: Row[] = [];
let writes: { filter: Row; model: string; update: Row }[] = [];
readDealTables({
	contacts: () => contacts,
	deals: () => deals,
	sponsorships: () => sponsorships,
	writes: () => writes,
});

beforeEach(() => {
	resetDealSlots();
	sponsorships = [slotRow()];
	deals = dealRows();
	contacts = [contactRow()];
	writes = [];
});

afterAll(restoreDealSlots);

describe("deal slot checkout", () => {
	it("is refused while the switch is not exactly true, and Polar is not called", async () => {
		for (const value of ["", "false", "1", "TRUE", "yes"]) {
			process.env.DEALS_CHECKOUT_ENABLED = value;
			await expect(
				createDealSlotCheckout("deal-featured", "key-1", "https://ok.test/")
			).rejects.toBeInstanceOf(CheckoutNotAvailableError);
		}
		delete process.env.DEALS_CHECKOUT_ENABLED;
		await expect(
			createDealSlotCheckout("deal-hero", "key-1", "https://ok.test/")
		).rejects.toBeInstanceOf(CheckoutNotAvailableError);
		expect(checkoutCreate).not.toHaveBeenCalled();
	});

	it("needs the product of the slot to be configured", async () => {
		process.env.POLAR_PRODUCT_DEAL_HERO = "";
		await expect(
			createDealSlotCheckout("deal-hero", "key-1", "https://ok.test/")
		).rejects.toBeInstanceOf(CheckoutNotConfiguredError);
		expect(checkoutCreate).not.toHaveBeenCalled();
	});

	it("refuses anything that is not a deal slot", async () => {
		await expect(
			createDealSlotCheckout("spotlight" as never, "key-1", "https://ok.test/")
		).rejects.toBeInstanceOf(CheckoutNotAvailableError);
		expect(checkoutCreate).not.toHaveBeenCalled();
	});

	it("sells the configured product of the slot, without discounts", async () => {
		const result = await createDealSlotCheckout(
			"deal-hero",
			"key-9",
			"https://updatenight.example.test/deals/submit?paid=1"
		);
		expect(result).toEqual({ url: "https://checkout.example.test/deal-slot" });
		expect(checkoutCreate).toHaveBeenCalledTimes(1);
		expect(checkoutCreate.mock.calls[0]?.[0]).toEqual({
			products: [HERO_PRODUCT],
			successUrl: "https://updatenight.example.test/deals/submit?paid=1",
			allowDiscountCodes: false,
			metadata: { type: "deal-slot", slot: "deal-hero", onboardToken: "key-9" },
		});
		// The seasonal discounts of plans never apply to a deal slot.
		expect(discountList).not.toHaveBeenCalled();
	});
});

describe("deal slot payment", () => {
	it("features the deal of the stored row until the campaign ends", async () => {
		await applyVerifiedPolarEvent(paidEvent());
		expect(deal()).toMatchObject({
			featured: "featured",
			sponsorshipId: SLOT_ROW,
		});
		expect(sponsorships[0]).toMatchObject({
			status: "active",
			polarOrderId: "order_1",
			buyerEmail: "buyer@acme.com",
			endsAt: CAMPAIGN_END,
		});
		expect(sponsorships[0]?.dealNote).toBeUndefined();
		// The deal stays a draft: an admin still publishes it.
		expect(deal().status).toBe("draft");
		expect(deal(OTHER_DEAL).featured).toBe("none");
	});

	it("takes the deal and the slot from the stored row, never from the event", async () => {
		await applyVerifiedPolarEvent(
			paidEvent(
				{},
				{
					slot: "deal-hero",
					dealId: OTHER_DEAL,
					campaignId: "c00000000000000000000009",
					featured: "hero",
				}
			)
		);
		expect(deal().featured).toBe("featured");
		expect(deal(OTHER_DEAL).featured).toBe("none");
	});

	it("gives nothing unless the order is paid for the product of the slot", async () => {
		const refused = [
			paidEvent({ status: "pending" }),
			paidEvent({ status: "refunded" }),
			paidEvent({ status: undefined }),
			paidEvent({ id: undefined }),
			// Paid for another product: the hero row cannot be had for the
			// featured price, and neither for the price of a plan.
			paidEvent({ product_id: HERO_PRODUCT }),
			paidEvent({ product_id: "prod_spotlight" }),
			paidEvent({ product_id: undefined }),
			paidEvent({}, { onboardToken: "unknown-key" }),
			paidEvent({}, { onboardToken: undefined }),
			{ ...paidEvent(), type: "order.created" },
			{ ...paidEvent(), type: "subscription.created" },
			{ ...paidEvent(), type: "order.refunded" },
		];
		for (const event of refused) {
			await applyVerifiedPolarEvent(event as never);
		}
		expect(writes).toEqual([]);
		expect(deal().featured).toBe("none");
		expect(sponsorships[0]?.status).toBe("pending");
	});

	it("gives nothing when the product of the slot is not configured", async () => {
		process.env.POLAR_PRODUCT_DEAL_FEATURED = "";
		await applyVerifiedPolarEvent(paidEvent({ product_id: "" }));
		await applyVerifiedPolarEvent(paidEvent());
		expect(writes).toEqual([]);
		expect(deal().featured).toBe("none");
	});

	it("a cheaper slot's payment cannot activate a hero row", async () => {
		sponsorships = [slotRow({ slot: "deal-hero" })];
		await applyVerifiedPolarEvent(paidEvent());
		expect(deal().featured).toBe("none");
		expect(sponsorships[0]?.status).toBe("pending");
		await applyVerifiedPolarEvent(paidEvent({ product_id: HERO_PRODUCT }));
		expect(deal().featured).toBe("hero");
	});

	it("applies the same order once", async () => {
		await applyVerifiedPolarEvent(paidEvent());
		const after = writes.length;
		expect(
			await applyDealSlotPaid({
				id: "order_1",
				status: "paid",
				productId: FEATURED_PRODUCT,
				onboardToken: "key-1",
			})
		).toBe("already_applied");
		await applyVerifiedPolarEvent(paidEvent());
		expect(writes).toHaveLength(after);
	});

	it("another order cannot take over a row that is paid, canceled or expired", async () => {
		await applyVerifiedPolarEvent(paidEvent());
		const after = writes.length;
		await applyVerifiedPolarEvent(paidEvent({ id: "order_2" }));
		expect(writes).toHaveLength(after);
		expect(sponsorships[0]?.polarOrderId).toBe("order_1");
		for (const status of ["canceled", "expired"]) {
			sponsorships = [slotRow({ status })];
			writes = [];
			await applyVerifiedPolarEvent(paidEvent({ id: "order_3" }));
			expect(writes).toEqual([]);
		}
	});

	it("finishes an order whose first delivery stopped halfway", async () => {
		// Tied to the order, but the position was not given yet.
		sponsorships = [slotRow({ polarOrderId: "order_1" })];
		await applyVerifiedPolarEvent(paidEvent());
		expect(deal().featured).toBe("featured");
		expect(sponsorships[0]?.status).toBe("active");
	});

	it("does not touch a sponsor placement, whatever the event says", async () => {
		sponsorships = [
			{
				_id: SLOT_ROW,
				slot: "spotlight",
				status: "pending",
				onboardToken: "key-1",
			},
		];
		await applyVerifiedPolarEvent(paidEvent());
		expect(writes).toEqual([]);
		expect(sponsorships[0]?.status).toBe("pending");
	});

	it("a sponsorship event cannot activate a deal slot row", async () => {
		for (const type of ["order.paid", "subscription.created"]) {
			await applyVerifiedPolarEvent({
				type,
				data: {
					id: "order_x",
					status: type === "order.paid" ? "paid" : "active",
					product_id: "prod_spotlight",
					metadata: {
						type: "sponsorship",
						slot: "spotlight",
						onboardToken: "key-1",
					},
				},
			});
		}
		expect(sponsorships[0]?.status).toBe("pending");
		expect(deal().featured).toBe("none");
	});

	it("records the purchase as an opt-in without touching an opt-out", async () => {
		const [contact] = contacts;
		if (!contact) {
			throw new Error("fixture");
		}
		contact.optedOut = true;
		await applyVerifiedPolarEvent(paidEvent());
		expect(contact.consentSource).toBe("slot_purchased");
		expect(contact.consentAt).toBeInstanceOf(Date);
		expect(contact.optedOut).toBe(true);
		for (const write of writesTo("MerchantContact")) {
			expect(JSON.stringify(write.update)).not.toContain("optedOut");
		}
	});

	it("keeps an earlier opt-in", async () => {
		const earlier = new Date("2026-01-01T00:00:00.000Z");
		contacts = [
			{ _id: CONTACT, consentAt: earlier, consentSource: "invite_checkbox" },
		];
		await applyVerifiedPolarEvent(paidEvent());
		expect(contacts[0]).toMatchObject({
			consentAt: earlier,
			consentSource: "invite_checkbox",
		});
	});

	it("never moves a deal down", async () => {
		deal().featured = "hero";
		await applyVerifiedPolarEvent(paidEvent());
		expect(deal().featured).toBe("hero");
		expect(sponsorships[0]?.status).toBe("active");
		// The buyer got nothing for it, so an admin pays it back.
		expect(String(sponsorships[0]?.dealNote)).toContain("Refund");
	});

	it("flags a paid row whose deal is gone instead of featuring anything", async () => {
		deals = deals.filter((row) => row._id !== DEAL);
		await applyVerifiedPolarEvent(paidEvent());
		expect(sponsorships[0]?.status).toBe("active");
		expect(String(sponsorships[0]?.dealNote)).toContain("Refund");
		expect(writesTo("Deal")).toEqual([]);
	});
});
