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
	date,
	discountList,
	findRequest,
	OTHER_REQUEST_ID,
	payments,
	REQUEST_ID,
	readStoredRequest,
	requestWrites,
	resetFastTrack,
	restoreFastTrack,
	subscriptionWrites,
	updateRequest,
	waitingRequest,
} from "./fast-track.fixtures.ts";

let storedRequest: Record<string, unknown> | null = null;
readStoredRequest(() => storedRequest);

beforeEach(() => {
	storedRequest = waitingRequest;
	resetFastTrack();
});

afterEach(() => {
	setSystemTime();
});

afterAll(restoreFastTrack);

describe("fast-track checkout", () => {
	it("starts a checkout of the fast-track product for the owner of the request", async () => {
		const checkout = await payments.createFastTrackCheckout(
			"owner",
			REQUEST_ID
		);

		expect(checkout).toEqual({
			url: "https://checkout.example.test/fast-track",
		});
		expect(findRequest).toHaveBeenCalledWith(REQUEST_ID);
		expect(checkoutCreate).toHaveBeenCalledTimes(1);
		expect(checkoutCreate).toHaveBeenCalledWith({
			products: ["fast-track-product"],
			successUrl: "http://localhost:3001/success",
			externalCustomerId: "owner",
			allowDiscountCodes: false,
			metadata: {
				type: "fast-track",
				toolRequestId: REQUEST_ID,
				userId: "owner",
			},
		});
	});

	it("never gets a seasonal discount", async () => {
		await payments.createFastTrackCheckout("owner", REQUEST_ID);

		expect(discountList).not.toHaveBeenCalled();
		expect(checkoutCreate.mock.calls[0]?.[0]).not.toHaveProperty("discountId");
	});

	it("refuses a request of another user exactly like one that does not exist", async () => {
		const refusals: unknown[] = [];
		for (const stored of [
			null,
			{ userId: "someone-else", status: "pending" },
			{ status: "pending" },
			{ userId: "", status: "pending" },
		]) {
			storedRequest = stored;
			const error = await payments
				.createFastTrackCheckout("owner", REQUEST_ID)
				.catch((caught: unknown) => caught);
			expect(error).toBeInstanceOf(payments.FastTrackRefusedError);
			refusals.push({
				reason: (error as { reason?: string }).reason,
				message: (error as Error).message,
			});
		}

		expect(new Set(refusals.map((refusal) => JSON.stringify(refusal)))).toEqual(
			new Set([
				JSON.stringify({
					reason: "not_found",
					message: "Fast-track review cannot be bought for this request.",
				}),
			])
		);
		expect(checkoutCreate).not.toHaveBeenCalled();
	});

	it("refuses an id that is not a request id without asking the database", async () => {
		for (const id of ["", "abc", "../admin", `${REQUEST_ID}0`, "{$ne:null}"]) {
			await expect(
				payments.createFastTrackCheckout("owner", id)
			).rejects.toMatchObject({ reason: "not_found" });
		}
		await expect(
			payments.createFastTrackCheckout("", REQUEST_ID)
		).rejects.toMatchObject({ reason: "not_found" });

		expect(findRequest).not.toHaveBeenCalled();
		expect(checkoutCreate).not.toHaveBeenCalled();
	});

	it("sells the fee once per request and only while the request waits", async () => {
		storedRequest = { userId: "owner", status: "pending", priority: true };
		await expect(
			payments.createFastTrackCheckout("owner", REQUEST_ID)
		).rejects.toMatchObject({ reason: "already_fast_tracked" });

		storedRequest = { userId: "owner", status: "reviewed", priority: false };
		await expect(
			payments.createFastTrackCheckout("owner", REQUEST_ID)
		).rejects.toMatchObject({ reason: "already_reviewed" });

		expect(checkoutCreate).not.toHaveBeenCalled();
	});

	it("is not configured without the product id or the access token, and calls nothing", async () => {
		for (const blank of [undefined, "", "  "]) {
			if (blank === undefined) {
				delete process.env.POLAR_PRODUCT_FAST_TRACK;
			} else {
				process.env.POLAR_PRODUCT_FAST_TRACK = blank;
			}
			expect(payments.fastTrackConfigured()).toBe(false);
			await expect(
				payments.createFastTrackCheckout("owner", REQUEST_ID)
			).rejects.toBeInstanceOf(payments.CheckoutNotConfiguredError);
		}
		process.env.POLAR_PRODUCT_FAST_TRACK = "fast-track-product";
		delete process.env.POLAR_ACCESS_TOKEN;
		expect(payments.fastTrackConfigured()).toBe(false);
		await expect(
			payments.createFastTrackCheckout("owner", REQUEST_ID)
		).rejects.toBeInstanceOf(payments.CheckoutNotConfiguredError);

		expect(findRequest).not.toHaveBeenCalled();
		expect(checkoutCreate).not.toHaveBeenCalled();
	});
});

const paidEvent = {
	type: "order.paid",
	timestamp: date,
	data: {
		id: "order-fast-track",
		status: "paid",
		customer: { external_id: "owner" },
		metadata: {
			type: "fast-track",
			toolRequestId: REQUEST_ID,
			userId: "owner",
		},
		product: { id: "fast-track-product" },
	},
};

describe("fast-track webhook", () => {
	it("marks the request of the buyer as priority after a paid order of the fast-track product", async () => {
		await payments.applyVerifiedPolarEvent(paidEvent);

		expect(requestWrites).toEqual([
			[
				{ _id: REQUEST_ID, userId: "owner", priority: { $ne: true } },
				{
					$set: {
						priority: true,
						priorityPaidAt: new Date(date),
						priorityOrderId: "order-fast-track",
					},
				},
			],
		]);
		expect(subscriptionWrites).toHaveLength(0);
	});

	it("is the same conditional write when the event is delivered again", async () => {
		await payments.applyVerifiedPolarEvent(paidEvent);
		await payments.applyVerifiedPolarEvent(paidEvent);

		// The filter only matches a request that is not priority yet, so the
		// second delivery cannot move the paid date or change anything else.
		expect(requestWrites).toHaveLength(2);
		expect(requestWrites[1]).toEqual(requestWrites[0]);
		expect(requestWrites[0]?.[0]).toMatchObject({ priority: { $ne: true } });
	});

	it("does nothing for an order that is not paid", async () => {
		for (const event of [
			{ ...paidEvent, type: "order.created" },
			{ ...paidEvent, type: "order.updated" },
			{ ...paidEvent, type: "order.refunded" },
			{ ...paidEvent, type: "checkout.created" },
			{ ...paidEvent, data: { ...paidEvent.data, status: "pending" } },
			{ ...paidEvent, data: { ...paidEvent.data, status: "refunded" } },
			{ ...paidEvent, data: { ...paidEvent.data, status: undefined } },
		]) {
			await payments.applyVerifiedPolarEvent(event);
		}

		expect(updateRequest).not.toHaveBeenCalled();
		expect(subscriptionWrites).toHaveLength(0);
	});

	it("does nothing for an order of any other product, whatever its metadata says", async () => {
		for (const product of [
			undefined,
			{},
			{ id: "some-cheaper-product" },
			{ id: "pro-yearly-product" },
			{ id: "lifetime-product" },
			{ id: "project-pack-product" },
		]) {
			await payments.applyVerifiedPolarEvent({
				...paidEvent,
				data: { ...paidEvent.data, product },
			});
		}

		expect(updateRequest).not.toHaveBeenCalled();
		// An order marked as a fast-track fee never becomes a plan either.
		expect(subscriptionWrites).toHaveLength(0);
	});

	it("does nothing while the fast-track product is not configured", async () => {
		delete process.env.POLAR_PRODUCT_FAST_TRACK;
		await payments.applyVerifiedPolarEvent(paidEvent);
		await payments.applyVerifiedPolarEvent({
			...paidEvent,
			data: { ...paidEvent.data, product: { id: "" } },
		});

		expect(updateRequest).not.toHaveBeenCalled();
	});

	it("does nothing without a buyer or without a usable request id", async () => {
		await payments.applyVerifiedPolarEvent({
			...paidEvent,
			data: {
				...paidEvent.data,
				customer: {},
				metadata: { type: "fast-track", toolRequestId: REQUEST_ID },
			},
		});
		for (const toolRequestId of [undefined, "", "abc", { $ne: null }, 42]) {
			await payments.applyVerifiedPolarEvent({
				...paidEvent,
				data: {
					...paidEvent.data,
					metadata: { type: "fast-track", toolRequestId } as never,
				},
			});
		}

		expect(updateRequest).not.toHaveBeenCalled();
	});

	it("only ever matches a request of the buyer", async () => {
		await payments.applyVerifiedPolarEvent({
			...paidEvent,
			data: {
				...paidEvent.data,
				customer: { external_id: "buyer" },
				metadata: {
					type: "fast-track",
					toolRequestId: OTHER_REQUEST_ID,
					userId: "owner",
				},
			},
		});

		// The buyer is the signed-in customer of the order, not the metadata.
		expect(requestWrites[0]?.[0]).toEqual({
			_id: OTHER_REQUEST_ID,
			userId: "buyer",
			priority: { $ne: true },
		});
	});
});
