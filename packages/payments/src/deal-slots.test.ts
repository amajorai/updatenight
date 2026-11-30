import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";

const KEYS = [
	"DEALS_CHECKOUT_ENABLED",
	"POLAR_ACCESS_TOKEN",
	"POLAR_PRODUCT_DEAL_FEATURED",
	"POLAR_PRODUCT_DEAL_HERO",
	"POLAR_PRODUCT_DEAL_PASS",
	"POLAR_PRODUCT_SPONSOR_SPOTLIGHT",
	"SKIP_ENV_VALIDATION",
] as const;
const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
process.env.SKIP_ENV_VALIDATION = "1";

type Row = Record<string, unknown>;

const CONTACT = "a00000000000000000000001";
const CAMPAIGN = "c00000000000000000000001";
const DEAL = "d00000000000000000000001";
const OTHER_DEAL = "d00000000000000000000002";
const SLOT_ROW = "500000000000000000000001";
const DAY = 86_400_000;
const NOW = Date.now();
const CAMPAIGN_END = new Date(NOW + 6 * DAY);
const FEATURED_PRODUCT = "prod_deal_featured";
const HERO_PRODUCT = "prod_deal_hero";
const PASS_PRODUCT = "prod_deal_pass";

let sponsorships: Row[] = [];
let deals: Row[] = [];
let campaigns: Row[] = [];
let contacts: Row[] = [];
let writes: { filter: Row; model: string; update: Row }[] = [];

function same(left: unknown, right: unknown): boolean {
	if (left instanceof Date && right instanceof Date) {
		return left.getTime() === right.getTime();
	}
	if (typeof left === "boolean" || typeof right === "boolean") {
		return left === right;
	}
	return String(left) === String(right);
}

function meets(value: unknown, condition: unknown): boolean {
	if (
		!condition ||
		typeof condition !== "object" ||
		condition instanceof Date ||
		Array.isArray(condition)
	) {
		return same(value, condition);
	}
	const ops = condition as {
		$exists?: boolean;
		$gt?: Date;
		$in?: unknown[];
		$ne?: unknown;
	};
	if ("$exists" in ops && (value !== undefined) !== ops.$exists) {
		return false;
	}
	if ("$ne" in ops && value !== undefined && same(value, ops.$ne)) {
		return false;
	}
	if (ops.$in && !ops.$in.some((item) => same(value, item))) {
		return false;
	}
	if (ops.$gt && !(value instanceof Date && value > ops.$gt)) {
		return false;
	}
	return true;
}

function matches(row: Row, filter: Row): boolean {
	return Object.entries(filter).every(([key, condition]) => {
		if (key === "$or") {
			return (condition as Row[]).some((option) => matches(row, option));
		}
		return meets(row[key], condition);
	});
}

function applyUpdate(row: Row, update: Row): void {
	Object.assign(row, (update.$set as Row | undefined) ?? {});
	for (const [field, value] of Object.entries(
		(update.$max as Row | undefined) ?? {}
	)) {
		const current = row[field];
		if (!(current instanceof Date) || current < (value as Date)) {
			row[field] = value;
		}
	}
}

function query<T>(read: () => T) {
	const chain = {
		select: () => chain,
		lean: () => Promise.resolve(read()),
	};
	return chain;
}

function model(name: string, rows: () => Row[]) {
	const update = (filter: Row, change: Row, many: boolean) => {
		writes.push({ model: name, filter, update: change });
		const hit = rows().filter((row) => matches(row, filter));
		const targets = many ? hit : hit.slice(0, 1);
		for (const row of targets) {
			applyUpdate(row, change);
		}
		return Promise.resolve({
			matchedCount: targets.length,
			modifiedCount: targets.length,
		});
	};
	return {
		findById: (id: unknown) =>
			query(() => rows().find((row) => String(row._id) === String(id)) ?? null),
		findOne: (filter: Row) =>
			query(() => rows().find((row) => matches(row, filter)) ?? null),
		find: (filter: Row) =>
			query(() => rows().filter((row) => matches(row, filter))),
		updateOne: (filter: Row, change: Row) => update(filter, change, false),
		updateMany: (filter: Row, change: Row) => update(filter, change, true),
	};
}

const checkoutCreate = mock(async (_input: Row) => ({
	url: "https://checkout.example.test/deal-slot",
}));
const discountList = mock(async () => ({ result: { items: [] } }));
class TestPolar {
	checkouts = { create: checkoutCreate };
	discounts = { list: discountList };
}

mock.module("@polar-sh/sdk", () => ({ Polar: TestPolar }));
mock.module("@updatenight/db", () => ({
	Sponsorship: model("Sponsorship", () => sponsorships),
	Deal: model("Deal", () => deals),
	Campaign: model("Campaign", () => campaigns),
	MerchantContact: model("MerchantContact", () => contacts),
	Entry: model("Entry", () => []),
}));

const {
	applyVerifiedPolarEvent,
	CheckoutNotAvailableError,
	CheckoutNotConfiguredError,
	createDealSlotCheckout,
} = await import("./index.ts");
const { applyDealSlotPaid } = await import("./deal-slots.ts");

function slotRow(overrides: Row = {}): Row {
	return {
		_id: SLOT_ROW,
		slot: "deal-featured",
		status: "pending",
		onboardToken: "key-1",
		dealId: DEAL,
		campaignId: CAMPAIGN,
		merchantContactId: CONTACT,
		merchantUrl: "https://www.acme.com/",
		countries: ["SG"],
		...overrides,
	};
}

function paidEvent(overrides: Row = {}, metadata: Row = {}) {
	return {
		type: "order.paid",
		data: {
			id: "order_1",
			status: "paid",
			product_id: FEATURED_PRODUCT,
			customer: { email: "buyer@acme.com" },
			metadata: {
				type: "deal-slot",
				slot: "deal-featured",
				onboardToken: "key-1",
				...metadata,
			},
			...overrides,
		},
	};
}

function deal(id = DEAL): Row {
	const row = deals.find((item) => item._id === id);
	if (!row) {
		throw new Error(`no deal ${id}`);
	}
	return row;
}

function writesTo(name: string) {
	return writes.filter((write) => write.model === name);
}

beforeEach(() => {
	process.env.DEALS_CHECKOUT_ENABLED = "true";
	process.env.POLAR_ACCESS_TOKEN = "polar-test-token";
	process.env.POLAR_PRODUCT_DEAL_FEATURED = FEATURED_PRODUCT;
	process.env.POLAR_PRODUCT_DEAL_HERO = HERO_PRODUCT;
	process.env.POLAR_PRODUCT_DEAL_PASS = PASS_PRODUCT;
	process.env.POLAR_PRODUCT_SPONSOR_SPOTLIGHT = "prod_spotlight";
	sponsorships = [slotRow()];
	deals = [
		{
			_id: DEAL,
			campaignId: CAMPAIGN,
			merchantUrl: "https://www.acme.com/",
			status: "draft",
			featured: "none",
			countries: ["SG"],
			endsAt: CAMPAIGN_END,
		},
		{
			_id: OTHER_DEAL,
			campaignId: CAMPAIGN,
			merchantUrl: "https://other.example/",
			status: "published",
			featured: "none",
			countries: ["SG"],
			endsAt: CAMPAIGN_END,
		},
	];
	campaigns = [{ _id: CAMPAIGN, endsAt: CAMPAIGN_END }];
	contacts = [{ _id: CONTACT, email: "deals@acme.com", optedOut: false }];
	writes = [];
	checkoutCreate.mockClear();
	discountList.mockClear();
});

afterAll(() => {
	for (const key of KEYS) {
		const value = original[key];
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	}
});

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
	});

	it("flags a paid row whose deal is gone instead of featuring anything", async () => {
		deals = deals.filter((row) => row._id !== DEAL);
		await applyVerifiedPolarEvent(paidEvent());
		expect(sponsorships[0]?.status).toBe("active");
		expect(String(sponsorships[0]?.dealNote)).toContain("Refund");
		expect(writesTo("Deal")).toEqual([]);
	});
});

describe("hero payment", () => {
	const heroEvent = () =>
		paidEvent({ product_id: HERO_PRODUCT }, { slot: "deal-hero" });
	const takenHero = (id: string, extra: Row = {}) => ({
		_id: id,
		slot: "deal-hero",
		status: "active",
		campaignId: CAMPAIGN,
		countries: ["SG"],
		...extra,
	});

	beforeEach(() => {
		sponsorships = [slotRow({ slot: "deal-hero" })];
	});

	it("gives the hero position while the country has room", async () => {
		sponsorships.push(takenHero("h1"), takenHero("h2"));
		await applyVerifiedPolarEvent(heroEvent());
		expect(deal().featured).toBe("hero");
		expect(sponsorships[0]).toMatchObject({
			status: "active",
			countries: ["SG"],
			endsAt: CAMPAIGN_END,
		});
	});

	it("counts again at payment and flags the order when the country is full", async () => {
		sponsorships.push(takenHero("h1"), takenHero("h2"), takenHero("h3"));
		await applyVerifiedPolarEvent(heroEvent());
		expect(deal().featured).toBe("none");
		expect(sponsorships[0]?.status).toBe("active");
		expect(String(sponsorships[0]?.dealNote)).toContain("SG");
		expect(writesTo("Deal")).toEqual([]);
	});

	it("does not count other campaigns, other countries or flagged rows", async () => {
		sponsorships.push(
			takenHero("h1"),
			takenHero("h2"),
			takenHero("h3", { campaignId: "c00000000000000000000009" }),
			takenHero("h4", { countries: ["MY"] }),
			takenHero("h5", { dealNote: "Paid, but the hero spots were full." }),
			takenHero("h6", { status: "pending" })
		);
		await applyVerifiedPolarEvent(heroEvent());
		expect(deal().featured).toBe("hero");
	});
});

describe("Deal Pass payment", () => {
	const passEvent = () =>
		paidEvent({ product_id: PASS_PRODUCT }, { slot: "deal-pass" });

	beforeEach(() => {
		sponsorships = [slotRow({ slot: "deal-pass", dealId: undefined })];
		deals.push(
			{
				_id: "d00000000000000000000003",
				merchantUrl: "https://www.acme.com/",
				status: "published",
				featured: "featured",
				endsAt: CAMPAIGN_END,
			},
			{
				_id: "d00000000000000000000004",
				merchantUrl: "https://www.acme.com/",
				status: "published",
				featured: "hero",
				endsAt: CAMPAIGN_END,
			},
			{
				_id: "d00000000000000000000005",
				merchantUrl: "https://www.acme.com/",
				status: "expired",
				featured: "none",
				endsAt: new Date(NOW - DAY),
			}
		);
	});

	it("puts a year on the merchant and moves its listed deals up", async () => {
		const before = Date.now();
		await applyVerifiedPolarEvent(passEvent());
		const until = contacts[0]?.dealPassUntil as Date;
		expect(until).toBeInstanceOf(Date);
		expect(until.getTime()).toBeGreaterThanOrEqual(before + 365 * DAY);
		expect(until.getTime()).toBeLessThanOrEqual(Date.now() + 365 * DAY);
		expect(deal().featured).toBe("pass");
		expect(deal("d00000000000000000000003").featured).toBe("pass");
		// A hero stays a hero, an expired deal and other merchants stay as they are.
		expect(deal("d00000000000000000000004").featured).toBe("hero");
		expect(deal("d00000000000000000000005").featured).toBe("none");
		expect(deal(OTHER_DEAL).featured).toBe("none");
		expect(sponsorships[0]).toMatchObject({
			status: "active",
			polarOrderId: "order_1",
		});
		expect((sponsorships[0]?.endsAt as Date).getTime()).toBe(until.getTime());
	});

	it("never shortens a pass that runs longer", async () => {
		const later = new Date(NOW + 500 * DAY);
		contacts = [{ _id: CONTACT, dealPassUntil: later }];
		await applyVerifiedPolarEvent(passEvent());
		expect(contacts[0]?.dealPassUntil).toBe(later);
	});

	it("is not given for the price of a featured deal", async () => {
		await applyVerifiedPolarEvent(
			paidEvent({ product_id: FEATURED_PRODUCT }, { slot: "deal-pass" })
		);
		expect(contacts[0]?.dealPassUntil).toBeUndefined();
		expect(writes).toEqual([]);
	});
});
