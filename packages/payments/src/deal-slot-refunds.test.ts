import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import {
	applyVerifiedPolarEvent,
	CONTACT,
	contactRow,
	DAY,
	DEAL,
	deal,
	dealRows,
	FEATURED_PRODUCT,
	HERO_PRODUCT,
	NOW,
	OTHER_DEAL,
	PASS_PRODUCT,
	paidEvent,
	type Row,
	readDealTables,
	resetDealSlots,
	restoreDealSlots,
	SLOT_ROW,
	slotRow,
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

const SECOND_ROW = "500000000000000000000002";
const secondRow = (extra: Row) =>
	slotRow({ _id: SECOND_ROW, onboardToken: "key-2", ...extra });
const secondOrder = (productId: string) =>
	paidEvent(
		{ id: "order_2", product_id: productId },
		{ onboardToken: "key-2" }
	);
const refunded = (event: ReturnType<typeof paidEvent>) => ({
	type: "order.refunded",
	data: { ...event.data, status: "refunded" },
});

beforeEach(() => {
	resetDealSlots();
	sponsorships = [slotRow()];
	deals = dealRows();
	contacts = [contactRow()];
	writes = [];
});

afterAll(restoreDealSlots);

describe("a second payment for a position the deal has", () => {
	it("is marked for a refund by hand and leaves the first one alone", async () => {
		sponsorships.push(secondRow({}));
		await applyVerifiedPolarEvent(paidEvent());
		await applyVerifiedPolarEvent(secondOrder(FEATURED_PRODUCT));

		expect(deal()).toMatchObject({
			featured: "featured",
			sponsorshipId: SLOT_ROW,
		});
		expect(sponsorships[0]?.dealNote).toBeUndefined();
		expect(String(sponsorships[1]?.dealNote)).toContain("Refund by hand");
	});

	it("is not seen in the same order that is sent again after a stop halfway", async () => {
		// The position was given, the row was not finished.
		sponsorships = [slotRow({ polarOrderId: "order_1" })];
		Object.assign(deal(), { featured: "featured", sponsorshipId: SLOT_ROW });
		await applyVerifiedPolarEvent(paidEvent());

		expect(sponsorships[0]?.status).toBe("active");
		expect(sponsorships[0]?.dealNote).toBeUndefined();
	});
});

describe("refund of a deal position", () => {
	it("takes the position back", async () => {
		await applyVerifiedPolarEvent(paidEvent());
		await applyVerifiedPolarEvent(refunded(paidEvent()));

		expect(deal().featured).toBe("none");
		expect(deal().sponsorshipId).toBeUndefined();
		expect(sponsorships[0]?.status).toBe("canceled");
	});

	it("keeps it after a part refund or the refund of another order", async () => {
		await applyVerifiedPolarEvent(paidEvent());
		const after = writes.length;
		await applyVerifiedPolarEvent({
			type: "order.refunded",
			data: { ...paidEvent().data, status: "partially_refunded" },
		});
		await applyVerifiedPolarEvent(refunded(paidEvent({ id: "order_9" })));

		expect(writes).toHaveLength(after);
		expect(deal().featured).toBe("featured");
	});

	it("gives nothing when the payment arrives after the refund", async () => {
		await applyVerifiedPolarEvent(refunded(paidEvent()));
		await applyVerifiedPolarEvent(paidEvent());

		expect(deal().featured).toBe("none");
		expect(sponsorships[0]?.status).toBe("canceled");
	});

	it("does not end a waiting row for an order of another product", async () => {
		await applyVerifiedPolarEvent(
			refunded(paidEvent({ product_id: HERO_PRODUCT }))
		);
		expect(sponsorships[0]?.status).toBe("pending");
		expect(writes).toEqual([]);
	});

	it("gives a hero deal its paid featured position back", async () => {
		sponsorships.push(secondRow({ slot: "deal-hero" }));
		await applyVerifiedPolarEvent(paidEvent());
		await applyVerifiedPolarEvent(secondOrder(HERO_PRODUCT));
		expect(deal().featured).toBe("hero");

		await applyVerifiedPolarEvent(refunded(secondOrder(HERO_PRODUCT)));
		expect(deal()).toMatchObject({
			featured: "featured",
			sponsorshipId: SLOT_ROW,
		});
	});

	it("leaves a position that an admin has set since", async () => {
		await applyVerifiedPolarEvent(paidEvent());
		deal().featured = "hero";
		await applyVerifiedPolarEvent(refunded(paidEvent()));

		expect(deal().featured).toBe("hero");
		expect(sponsorships[0]?.status).toBe("canceled");
	});
});

describe("refund of a Deal Pass", () => {
	const passOrder = () => paidEvent({ product_id: PASS_PRODUCT });
	const contact = () => contacts[0] as Row;

	beforeEach(() => {
		sponsorships = [slotRow({ slot: "deal-pass" })];
	});

	it("ends the year and moves the deals of the merchant back", async () => {
		await applyVerifiedPolarEvent(passOrder());
		expect(deal().featured).toBe("pass");
		expect(contact().dealPassUntil).toBeInstanceOf(Date);

		await applyVerifiedPolarEvent(refunded(passOrder()));
		expect(deal().featured).toBe("none");
		expect(contact().dealPassUntil).toBeUndefined();
	});

	it("gives a deal the position back that was paid on its own", async () => {
		sponsorships.push(secondRow({}));
		await applyVerifiedPolarEvent(secondOrder(FEATURED_PRODUCT));
		await applyVerifiedPolarEvent(passOrder());
		await applyVerifiedPolarEvent(refunded(passOrder()));

		expect(deal()).toMatchObject({
			featured: "featured",
			sponsorshipId: SECOND_ROW,
		});
	});

	it("keeps the pass another payment still gives", async () => {
		const other = new Date(NOW + 100 * DAY);
		sponsorships.push(
			secondRow({
				slot: "deal-pass",
				status: "active",
				polarOrderId: "order_2",
				endsAt: other,
			})
		);
		await applyVerifiedPolarEvent(passOrder());
		await applyVerifiedPolarEvent(refunded(passOrder()));

		expect(contact()._id).toBe(CONTACT);
		expect(contact().dealPassUntil).toEqual(other);
		expect(deal(DEAL).featured).toBe("pass");
		expect(deal(OTHER_DEAL).featured).toBe("none");
	});
});
