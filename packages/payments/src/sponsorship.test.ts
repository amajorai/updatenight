import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	setSystemTime,
} from "bun:test";
import {
	checkoutCreate,
	DAY,
	entry,
	entryWrites,
	NOW,
	orderEvent,
	PERIOD_END,
	payments,
	type Row,
	readSponsorshipTables,
	resetSponsorships,
	restoreSponsorships,
	row,
	sponsorship,
	storedEntry,
	subscriptionEvent,
} from "./sponsorship.fixtures.ts";

let sponsorshipRows: Row[] = [];
let entryRows: Row[] = [];
readSponsorshipTables({
	entries: () => entryRows,
	sponsorships: () => sponsorshipRows,
});

beforeEach(() => {
	resetSponsorships();
	sponsorshipRows = [sponsorship()];
	entryRows = [storedEntry()];
});

afterEach(() => {
	setSystemTime();
});

afterAll(restoreSponsorships);

describe("sponsor checkout", () => {
	it("does not sell a hidden or unknown placement", async () => {
		for (const slot of ["newsletter", "gold", "__proto__", ""]) {
			await expect(
				payments.createSponsorshipCheckout(
					slot as never,
					"token-1",
					"http://localhost:3001/sponsorships/onboard"
				)
			).rejects.toBeInstanceOf(payments.CheckoutNotAvailableError);
		}
		expect(checkoutCreate).not.toHaveBeenCalled();
	});

	it("is not configured without the product id of the placement", async () => {
		delete process.env.POLAR_PRODUCT_SPONSOR_PLATINUM;

		await expect(
			payments.createSponsorshipCheckout(
				"platinum",
				"token-1",
				"http://localhost:3001/sponsorships/onboard"
			)
		).rejects.toBeInstanceOf(payments.CheckoutNotConfiguredError);
		expect(checkoutCreate).not.toHaveBeenCalled();
	});
});

describe("sponsorship activation", () => {
	it("starts a category placement on a paid subscription and marks the entry until its end", async () => {
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.updated")
		);

		expect(row()).toMatchObject({
			status: "active",
			polarSubscriptionId: "polar-subscription-1",
			startsAt: NOW,
			endsAt: new Date(PERIOD_END),
			buyerEmail: "sponsor@example.com",
			// The slot and the kind are the ones stored at checkout.
			slot: "starter",
			kind: "tool",
		});
		expect(entry()).toEqual({
			_id: "entry-1",
			kind: "tool",
			sponsored: true,
			sponsoredUntil: new Date(PERIOD_END),
			categorySponsorUntil: new Date(PERIOD_END),
		});
	});

	it("does nothing for a subscription that is not paid", async () => {
		for (const status of ["incomplete", "trialing", "past_due", undefined]) {
			await payments.applyVerifiedPolarEvent(
				subscriptionEvent("subscription.created", { status })
			);
		}

		expect(row().status).toBe("pending");
		expect(row().polarSubscriptionId).toBeUndefined();
		expect(entryWrites).toHaveLength(0);
	});

	it("does nothing for an order that is only created, pending or refunded", async () => {
		sponsorshipRows = [sponsorship({ slot: "spotlight", kind: undefined })];

		await payments.applyVerifiedPolarEvent(orderEvent("order.created"));
		await payments.applyVerifiedPolarEvent(
			orderEvent("order.created", { status: "pending" })
		);
		await payments.applyVerifiedPolarEvent(
			orderEvent("order.paid", { status: "pending" })
		);
		await payments.applyVerifiedPolarEvent(
			orderEvent("order.paid", { status: "refunded" })
		);

		expect(row().status).toBe("pending");
		expect(entryWrites).toHaveLength(0);
	});

	it("does nothing when the paid product is not the one sold for that placement", async () => {
		sponsorshipRows = [sponsorship({ slot: "platinum", kind: undefined })];

		// The checkout metadata names the homepage placement, the money paid
		// was for the cheaper category product.
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent(
				"subscription.updated",
				{ product: { id: "starter-product" } },
				{ type: "sponsorship", slot: "platinum", onboardToken: "token-1" }
			)
		);
		sponsorshipRows.push(
			sponsorship({
				_id: "sponsorship-2",
				slot: "spotlight",
				onboardToken: "token-2",
			})
		);
		await payments.applyVerifiedPolarEvent(
			orderEvent(
				"order.paid",
				{ product: { id: "some-cheaper-product" } },
				{ type: "sponsorship", slot: "spotlight", onboardToken: "token-2" }
			)
		);

		expect(sponsorshipRows.map((item) => item.status)).toEqual([
			"pending",
			"pending",
		]);
		expect(entryWrites).toHaveLength(0);
	});

	it("never takes the slot from the event: the stored one decides", async () => {
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent(
				"subscription.updated",
				{},
				{
					type: "sponsorship",
					slot: "platinum",
					onboardToken: "token-1",
				}
			)
		);

		expect(row().slot).toBe("starter");
		expect(row().status).toBe("active");
	});

	it("marks a homepage placement without a category date", async () => {
		sponsorshipRows = [sponsorship({ slot: "platinum", kind: undefined })];

		await payments.applyVerifiedPolarEvent(
			subscriptionEvent(
				"subscription.created",
				{ product: { id: "platinum-product" } },
				{ type: "sponsorship", slot: "platinum", onboardToken: "token-1" }
			)
		);

		expect(entry()).toEqual({
			_id: "entry-1",
			kind: "tool",
			sponsored: true,
			sponsoredUntil: new Date(PERIOD_END),
		});
	});

	it("starts a featured listing for 30 days on a paid order, once", async () => {
		sponsorshipRows = [sponsorship({ slot: "spotlight", kind: undefined })];

		await payments.applyVerifiedPolarEvent(orderEvent("order.paid"));
		const firstEnd = new Date(NOW.getTime() + 30 * DAY);
		expect(row()).toMatchObject({
			status: "active",
			polarOrderId: "polar-order-1",
			startsAt: NOW,
			endsAt: firstEnd,
		});
		expect(entry()).toEqual({
			_id: "entry-1",
			kind: "tool",
			sponsored: true,
			sponsoredUntil: firstEnd,
		});

		// The same order delivered again ten days later does not start the 30
		// days over.
		setSystemTime(new Date(NOW.getTime() + 10 * DAY));
		await payments.applyVerifiedPolarEvent(orderEvent("order.paid"));

		expect(row().endsAt).toEqual(firstEnd);
		expect(row().startsAt).toEqual(NOW);
	});

	it("keeps the dates of a monthly placement when the order of a billing cycle arrives", async () => {
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.updated")
		);
		await payments.applyVerifiedPolarEvent(
			orderEvent(
				"order.paid",
				{ id: "cycle-order", product: { id: "starter-product" } },
				{ type: "sponsorship", slot: "starter", onboardToken: "token-1" }
			)
		);

		expect(row().endsAt).toEqual(new Date(PERIOD_END));
		expect(row().polarOrderId).toBeUndefined();
	});

	it("extends a placement at renewal, also after its product id was replaced", async () => {
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.updated")
		);
		process.env.POLAR_PRODUCT_SPONSOR_STARTER = "starter-product-new-price";
		const nextEnd = "2027-01-27T12:00:00.000Z";
		setSystemTime(new Date(PERIOD_END));

		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.updated", {
				current_period_end: nextEnd,
			})
		);

		expect(row()).toMatchObject({
			status: "active",
			startsAt: NOW,
			endsAt: new Date(nextEnd),
		});
		expect(entry().categorySponsorUntil).toEqual(new Date(nextEnd));
	});

	it("stores a paid one-time placement that was bought outside the site for an admin", async () => {
		sponsorshipRows = [];

		await payments.applyVerifiedPolarEvent(
			orderEvent("order.paid", {}, { type: "sponsorship", slot: "spotlight" })
		);
		// A monthly placement is never started from an order alone, and an
		// unknown slot starts nothing.
		await payments.applyVerifiedPolarEvent(
			orderEvent(
				"order.paid",
				{ id: "polar-order-2" },
				{ type: "sponsorship", slot: "platinum" }
			)
		);
		await payments.applyVerifiedPolarEvent(
			orderEvent(
				"order.paid",
				{ id: "polar-order-3" },
				{ type: "sponsorship", slot: "gold" }
			)
		);

		expect(sponsorshipRows).toHaveLength(1);
		expect(row()).toMatchObject({
			slot: "spotlight",
			status: "active",
			polarOrderId: "polar-order-1",
		});
	});
});

describe("events that belong to no sponsorship of this site", () => {
	it("change nothing, whatever they say was paid", async () => {
		const stranger = {
			type: "sponsorship",
			slot: "starter",
			onboardToken: "token-of-nobody",
		};

		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.updated", {}, stranger)
		);
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent(
				"subscription.canceled",
				{ status: "canceled" },
				stranger
			)
		);
		await payments.applyVerifiedPolarEvent(
			orderEvent("order.paid", {}, { ...stranger, slot: "spotlight" })
		);
		// Marked as a sponsorship, with no token and no Polar id to find one by.
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent(
				"subscription.updated",
				{ id: undefined },
				{ type: "sponsorship" }
			)
		);

		expect(sponsorshipRows).toEqual([sponsorship()]);
		expect(entryWrites).toHaveLength(0);
	});
});
