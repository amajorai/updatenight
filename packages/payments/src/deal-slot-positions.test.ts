import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import {
	applyVerifiedPolarEvent,
	CAMPAIGN,
	CAMPAIGN_END,
	CONTACT,
	contactRow,
	DAY,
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
