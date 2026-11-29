import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	setSystemTime,
} from "bun:test";

const KEYS = [
	"POLAR_ACCESS_TOKEN",
	"POLAR_PRODUCT_SPONSOR_NEWSLETTER",
	"POLAR_PRODUCT_SPONSOR_PLATINUM",
	"POLAR_PRODUCT_SPONSOR_SPOTLIGHT",
	"POLAR_PRODUCT_SPONSOR_STARTER",
	"SKIP_ENV_VALIDATION",
] as const;
const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
process.env.SKIP_ENV_VALIDATION = "1";

type Row = Record<string, unknown>;
let sponsorshipRows: Row[] = [];
let entryRows: Row[] = [];
const entryWrites: unknown[][] = [];

function matches(row: Row, filter: Row): boolean {
	return Object.entries(filter).every(([key, condition]) => {
		const value = row[key];
		if (
			condition &&
			typeof condition === "object" &&
			!(condition instanceof Date)
		) {
			const range = condition as { $gt?: Date; $lte?: Date };
			if (range.$gt) {
				return value instanceof Date && value > range.$gt;
			}
			if (range.$lte) {
				return value instanceof Date && value <= range.$lte;
			}
		}
		return value === condition;
	});
}

function applyUpdate(row: Row, update: Row): void {
	Object.assign(row, (update.$set as Row | undefined) ?? {});
	for (const field of Object.keys((update.$unset as Row | undefined) ?? {})) {
		delete row[field];
	}
}

const checkoutCreate = mock(async (_input: Row) => ({
	url: "https://checkout.example.test/sponsor",
}));
class TestPolar {
	checkouts = { create: checkoutCreate };
	discounts = { list: async () => ({ result: { items: [] } }) };
}

mock.module("@polar-sh/sdk", () => ({ Polar: TestPolar }));
mock.module("@updatenight/db", () => ({
	Sponsorship: {
		findOne: (filter: Row) => ({
			lean: async () =>
				sponsorshipRows.find((row) => matches(row, filter)) ?? null,
		}),
		find: (filter: Row) => ({
			lean: async () => sponsorshipRows.filter((row) => matches(row, filter)),
		}),
		updateOne: (filter: Row, update: Row, options?: Row) => {
			const row = sponsorshipRows.find((item) => matches(item, filter));
			if (row) {
				applyUpdate(row, update);
				return Promise.resolve({ modifiedCount: 1 });
			}
			if (options?.upsert) {
				sponsorshipRows.push({
					_id: `created-${sponsorshipRows.length}`,
					...filter,
					...(update.$setOnInsert as Row),
				});
			}
			return Promise.resolve({ modifiedCount: 0 });
		},
	},
	Entry: {
		updateOne: (filter: Row, update: Row) => {
			entryWrites.push([filter, update]);
			const row = entryRows.find((item) => item._id === filter._id);
			if (row) {
				applyUpdate(row, update);
			}
			return Promise.resolve({ modifiedCount: row ? 1 : 0 });
		},
	},
	Subscription: {
		findOne: () => ({ lean: () => Promise.resolve(null) }),
		findOneAndUpdate: () => {
			throw new Error("a sponsorship event must never write a plan");
		},
	},
}));

const payments = await import("./index.ts");

const NOW = new Date("2026-11-27T12:00:00.000Z");
const PERIOD_END = "2026-12-27T12:00:00.000Z";
const DAY = 86_400_000;

function sponsorship(extra: Row = {}): Row {
	return {
		_id: "sponsorship-1",
		slot: "starter",
		kind: "tool",
		status: "pending",
		onboardToken: "token-1",
		entryId: "entry-1",
		...extra,
	};
}

function subscriptionEvent(
	type: string,
	data: Row = {},
	metadata: Row = {
		type: "sponsorship",
		slot: "starter",
		onboardToken: "token-1",
	}
) {
	return {
		type,
		timestamp: NOW.toISOString(),
		data: {
			id: "polar-subscription-1",
			status: "active",
			current_period_end: PERIOD_END,
			customer: { email: "sponsor@example.com" },
			product: { id: "starter-product" },
			metadata,
			...data,
		},
	};
}

function orderEvent(type: string, data: Row = {}, metadata?: Row) {
	return {
		type,
		timestamp: NOW.toISOString(),
		data: {
			id: "polar-order-1",
			status: "paid",
			customer: { email: "sponsor@example.com" },
			product: { id: "spotlight-product" },
			metadata: metadata ?? {
				type: "sponsorship",
				slot: "spotlight",
				onboardToken: "token-1",
			},
			...data,
		},
	};
}

const entry = () => entryRows[0] as Row;
const row = () => sponsorshipRows[0] as Row;

beforeEach(() => {
	setSystemTime(NOW);
	process.env.POLAR_ACCESS_TOKEN = "test-polar-token";
	process.env.POLAR_PRODUCT_SPONSOR_STARTER = "starter-product";
	process.env.POLAR_PRODUCT_SPONSOR_NEWSLETTER = "newsletter-product";
	process.env.POLAR_PRODUCT_SPONSOR_PLATINUM = "platinum-product";
	process.env.POLAR_PRODUCT_SPONSOR_SPOTLIGHT = "spotlight-product";
	sponsorshipRows = [sponsorship()];
	entryRows = [{ _id: "entry-1", kind: "tool", sponsored: false }];
	entryWrites.length = 0;
	checkoutCreate.mockClear();
});

afterEach(() => {
	setSystemTime();
});

afterAll(() => {
	for (const key of KEYS) {
		if (original[key] === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = original[key];
		}
	}
});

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

describe("sponsorship end", () => {
	beforeEach(async () => {
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.updated")
		);
		entryWrites.length = 0;
	});

	it("clears the entry when the subscription has ended", async () => {
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.canceled", { status: "canceled" })
		);

		expect(row().status).toBe("canceled");
		expect(entry()).toEqual({ _id: "entry-1", kind: "tool", sponsored: false });
	});

	it("ends it as well when the update event reports the end", async () => {
		for (const status of ["canceled", "unpaid", "incomplete_expired"]) {
			row().status = "active";
			await payments.applyVerifiedPolarEvent(
				subscriptionEvent("subscription.updated", { status })
			);

			expect(row().status).toBe("canceled");
			expect(entry().sponsored).toBe(false);
		}
	});

	it("runs until the end of the paid period when it is canceled for that date", async () => {
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.canceled", { status: "active" })
		);

		expect(row().status).toBe("active");
		expect(entry()).toMatchObject({
			sponsored: true,
			categorySponsorUntil: new Date(PERIOD_END),
		});

		// After that date the sweep ends it and clears the entry.
		setSystemTime(new Date(new Date(PERIOD_END).getTime() + 1000));
		expect(await payments.expireSponsorships()).toBe(1);
		expect(row().status).toBe("expired");
		expect(entry()).toEqual({ _id: "entry-1", kind: "tool", sponsored: false });
		// A second run finds nothing.
		expect(await payments.expireSponsorships()).toBe(0);
	});

	it("keeps the entry marked while another placement of it still runs", async () => {
		const later = new Date(NOW.getTime() + 20 * DAY);
		sponsorshipRows.push(
			sponsorship({
				_id: "sponsorship-2",
				slot: "spotlight",
				kind: undefined,
				status: "active",
				onboardToken: "token-2",
				endsAt: later,
			})
		);

		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.canceled", { status: "canceled" })
		);

		expect(entry()).toEqual({
			_id: "entry-1",
			kind: "tool",
			sponsored: true,
			sponsoredUntil: later,
		});
	});

	it("is not ended by the event of another subscription", async () => {
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.canceled", {
				id: "another-subscription",
				status: "canceled",
			})
		);
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.updated", {
				id: "another-subscription",
				status: "canceled",
			})
		);

		expect(row().status).toBe("active");
		expect(entryWrites).toHaveLength(0);
	});

	it("does not end what still runs when the sweep is called", async () => {
		expect(await payments.expireSponsorships()).toBe(0);

		expect(row().status).toBe("active");
		expect(entry().sponsored).toBe(true);
	});
});

describe("sponsor fields of an entry", () => {
	it("are set when the entry is linked after the payment arrived", async () => {
		sponsorshipRows = [sponsorship({ entryId: undefined })];
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.updated")
		);
		expect(entryWrites).toHaveLength(0);

		row().entryId = "entry-1";
		await payments.syncSponsoredEntry("entry-1");

		expect(entry()).toMatchObject({
			sponsored: true,
			categorySponsorUntil: new Date(PERIOD_END),
		});
	});

	it("are not set by a sponsorship that waits for payment or has run out", async () => {
		await payments.syncSponsoredEntry("entry-1");
		expect(entry()).toEqual({ _id: "entry-1", kind: "tool", sponsored: false });

		sponsorshipRows = [
			sponsorship({
				status: "active",
				endsAt: new Date(NOW.getTime() - 1000),
			}),
		];
		entryRows = [
			{
				_id: "entry-1",
				kind: "tool",
				sponsored: true,
				sponsoredUntil: new Date(NOW.getTime() - 1000),
				categorySponsorUntil: new Date(NOW.getTime() - 1000),
			},
		];
		await payments.syncSponsoredEntry("entry-1");

		expect(entry()).toEqual({ _id: "entry-1", kind: "tool", sponsored: false });
	});
});
