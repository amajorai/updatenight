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
	DAY,
	entry,
	entryWrites,
	NOW,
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
