import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	setSystemTime,
	spyOn,
} from "bun:test";
import {
	entry,
	orderEvent,
	payments,
	type Row,
	readSponsorshipTables,
	resetSponsorships,
	restoreSponsorships,
	revokeSubscription,
	row,
	sponsorship,
	storedEntry,
	subscriptionEvent,
} from "./sponsorship.fixtures.ts";

const { cancelSponsorships } = await import("./sponsorship-cancel.ts");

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

const polarError = (name: string) =>
	Object.assign(new Error("sponsor@example.com"), { name });

describe("an admin cancels a sponsorship", () => {
	beforeEach(async () => {
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.updated")
		);
	});

	it("ends the subscription at Polar and clears the entry", async () => {
		expect(await cancelSponsorships(["sponsorship-1"])).toBe(0);

		expect(revokeSubscription.mock.calls).toEqual([
			[{ id: "polar-subscription-1" }],
		]);
		expect(row().status).toBe("canceled");
		expect(entry().sponsored).toBe(false);
	});

	it("is not undone by a late event of the same subscription", async () => {
		await cancelSponsorships(["sponsorship-1"]);
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.updated")
		);
		expect(row().status).toBe("canceled");

		// The sponsor pays again later: that is a new subscription.
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.updated", { id: "polar-subscription-2" })
		);
		expect(row()).toMatchObject({
			status: "active",
			polarSubscriptionId: "polar-subscription-2",
		});
		expect(row().stoppedByAdmin).toBeUndefined();
	});

	it("counts a subscription that is already over as ended", async () => {
		for (const name of ["AlreadyCanceledSubscription", "ResourceNotFound"]) {
			row().status = "active";
			revokeSubscription.mockRejectedValueOnce(polarError(name));
			expect(await cancelSponsorships(["sponsorship-1"])).toBe(0);
			expect(row().status).toBe("canceled");
		}
	});

	it("keeps a place whose subscription Polar did not end, and logs no buyer", async () => {
		sponsorshipRows.push(
			sponsorship({
				_id: "sponsorship-2",
				onboardToken: "token-2",
				status: "active",
			})
		);
		revokeSubscription.mockRejectedValueOnce(polarError("SDKError"));
		const log = spyOn(console, "error").mockImplementation(() => undefined);
		try {
			expect(await cancelSponsorships(["sponsorship-1", "sponsorship-2"])).toBe(
				1
			);
			expect(log.mock.calls.flat().join(" ")).toContain("SDKError");
			expect(log.mock.calls.flat().join(" ")).not.toContain("example.com");
		} finally {
			log.mockRestore();
		}
		expect(row().status).toBe("active");
		expect(sponsorshipRows[1]?.status).toBe("canceled");
	});
});

describe("refund of a sponsorship", () => {
	const spotlight = () =>
		sponsorship({ slot: "spotlight", kind: undefined, status: "pending" });

	it("ends a one-time placement", async () => {
		sponsorshipRows = [spotlight()];
		await payments.applyVerifiedPolarEvent(orderEvent("order.paid"));
		expect(entry().sponsored).toBe(true);

		await payments.applyVerifiedPolarEvent(
			orderEvent("order.refunded", { status: "refunded" })
		);
		expect(row().status).toBe("canceled");
		expect(entry().sponsored).toBe(false);
	});

	it("keeps it after a part refund or the refund of another order", async () => {
		sponsorshipRows = [spotlight()];
		await payments.applyVerifiedPolarEvent(orderEvent("order.paid"));
		await payments.applyVerifiedPolarEvent(
			orderEvent("order.refunded", { status: "partially_refunded" })
		);
		await payments.applyVerifiedPolarEvent(
			orderEvent("order.refunded", { id: "order-9", status: "refunded" })
		);
		expect(row().status).toBe("active");
	});

	it("starts nothing when the payment arrives after the refund", async () => {
		sponsorshipRows = [spotlight()];
		await payments.applyVerifiedPolarEvent(
			orderEvent("order.refunded", { status: "refunded" })
		);
		await payments.applyVerifiedPolarEvent(orderEvent("order.paid"));
		expect(row().status).toBe("canceled");
		expect(entry().sponsored).toBe(false);
	});

	it("of one month leaves a monthly placement to its subscription", async () => {
		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.updated")
		);
		await payments.applyVerifiedPolarEvent(
			orderEvent("order.refunded", {
				status: "refunded",
				product: { id: "starter-product" },
			})
		);
		expect(row().status).toBe("active");

		await payments.applyVerifiedPolarEvent(
			subscriptionEvent("subscription.revoked", { status: "canceled" })
		);
		expect(row().status).toBe("canceled");
	});
});
