import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { memoryLaunches } from "@updatenight/db/testing/memory-launches";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import {
	addLaunchDays,
	launchDayOf,
	PAID_LAUNCH_PLACES,
} from "@updatenight/types/launches";

const KEYS = [
	"POLAR_ACCESS_TOKEN",
	"POLAR_LAUNCH_DATE_PRODUCT_ID",
	"SKIP_ENV_VALIDATION",
] as const;
const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
process.env.SKIP_ENV_VALIDATION = "1";
process.env.POLAR_ACCESS_TOKEN = "polar-test-token";

const PRODUCT = "prod_launch_date";
const NOW = new Date();
const TODAY = launchDayOf(NOW);
const DAY = addLaunchDays(TODAY, 3);
const PROJECT = "a00000000000000000000001";

const rows: Doc[] = [];
const checkoutCreate = mock(async (_input: Doc) => ({
	url: "https://checkout.example.test/launch",
}));
class TestPolar {
	checkouts = { create: checkoutCreate };
}

mock.module("@polar-sh/sdk", () => ({ Polar: TestPolar }));
mock.module("@updatenight/db", () => ({ Launch: memoryLaunches(rows) }));

const { applyVerifiedPolarEvent } = await import("./index.ts");
const {
	applyLaunchDatePaid,
	applyLaunchDateRefunded,
	CheckoutNotConfiguredError,
	createLaunchDateCheckout,
	launchDatesForSale,
} = await import("./launch-dates.ts");

function launch(overrides: Doc = {}): Doc {
	const row: Doc = {
		_id: `b0000000000000000000000${rows.length}`,
		projectId: PROJECT,
		ownerId: "owner-1",
		day: DAY,
		lane: "paid",
		place: 1,
		openFor: PROJECT,
		status: "held",
		likedBy: [],
		checkoutKey: "key-1",
		checkoutUrl: "https://checkout.example.test/launch",
		holdExpiresAt: new Date(NOW.getTime() + 60_000),
		...overrides,
	};
	rows.push(row);
	return row;
}

/** Another project's launch on a paid place of the same day. */
function neighbor(place: number, overrides: Doc = {}): Doc {
	return launch({
		projectId: `a0000000000000000000010${place}`,
		openFor: `a0000000000000000000010${place}`,
		checkoutKey: `neighbor-${place}`,
		place,
		status: "scheduled",
		...overrides,
	});
}

const order = (overrides: Doc = {}) => ({
	id: "order_1",
	status: "paid",
	productId: PRODUCT,
	onboardToken: "key-1",
	...overrides,
});

beforeEach(() => {
	process.env.POLAR_LAUNCH_DATE_PRODUCT_ID = PRODUCT;
	rows.length = 0;
	checkoutCreate.mockClear();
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

describe("the checkout of a launch day", () => {
	it("is off without a product, and Polar is not called", async () => {
		for (const value of ["", "  "]) {
			process.env.POLAR_LAUNCH_DATE_PRODUCT_ID = value;
			expect(launchDatesForSale()).toBe(false);
			await expect(
				createLaunchDateCheckout("key-1", "https://ok.test/")
			).rejects.toBeInstanceOf(CheckoutNotConfiguredError);
		}
		expect(checkoutCreate).not.toHaveBeenCalled();
	});

	it("names only the key and the configured product", async () => {
		expect(launchDatesForSale()).toBe(true);
		await createLaunchDateCheckout("key-1", "https://ok.test/");
		expect(checkoutCreate).toHaveBeenCalledWith({
			products: [PRODUCT],
			successUrl: "https://ok.test/",
			allowDiscountCodes: false,
			metadata: { type: "launch-date", onboardToken: "key-1" },
		});
	});
});

describe("a paid launch day", () => {
	it("is scheduled by the verified event, once", async () => {
		const row = launch();
		const event = {
			type: "order.paid",
			data: {
				id: "order_1",
				status: "paid",
				product_id: PRODUCT,
				metadata: { type: "launch-date", onboardToken: "key-1" },
			},
		};
		await applyVerifiedPolarEvent(event);
		expect(row).toMatchObject({
			place: 1,
			polarOrderId: "order_1",
			status: "scheduled",
		});
		const before = structuredClone(rows);
		await applyVerifiedPolarEvent(event);
		expect(rows).toEqual(before);
	});

	it("gives nothing for a wrong, unpaid or unknown order", async () => {
		const row = launch();
		for (const overrides of [
			{ status: "pending" },
			{ productId: "prod_other" },
			{ onboardToken: "key-2" },
			{ id: undefined },
		]) {
			expect(await applyLaunchDatePaid(order(overrides), NOW)).toBe("ignored");
		}
		expect(row.status).toBe("held");
	});

	it("never moves to another order, and a repeat does not bring back a canceled one", async () => {
		const row = launch();
		await applyLaunchDatePaid(order(), NOW);
		expect(await applyLaunchDatePaid(order({ id: "order_2" }), NOW)).toBe(
			"ignored"
		);
		expect(row.polarOrderId).toBe("order_1");
		row.status = "canceled";
		expect(await applyLaunchDatePaid(order(), NOW)).toBe("already_applied");
		expect(row.status).toBe("canceled");
	});

	it("gives one launch for two deliveries at once", async () => {
		launch();
		const outcomes = await Promise.all([
			applyLaunchDatePaid(order(), NOW),
			applyLaunchDatePaid(order(), NOW),
		]);
		expect(outcomes.sort()).toEqual(["already_applied", "scheduled"]);
	});

	it("takes a place of the day again when the hold ran out", async () => {
		neighbor(1);
		const row = launch({
			place: 2,
			holdExpiresAt: new Date(NOW.getTime() - 1),
		});
		expect(await applyLaunchDatePaid(order(), NOW)).toBe("scheduled");
		expect(row).toMatchObject({ openFor: PROJECT, place: 2, day: DAY });
	});

	it("waits for another day when its own is full or over", async () => {
		for (let place = 1; place <= PAID_LAUNCH_PLACES; place += 1) {
			neighbor(place);
		}
		const full = launch({ status: "expired", place: undefined });
		full.openFor = undefined;
		expect(await applyLaunchDatePaid(order(), NOW)).toBe("unplaced");
		expect(full).toMatchObject({
			polarOrderId: "order_1",
			status: "unplaced",
		});
		const over = launch({
			checkoutKey: "key-3",
			day: addLaunchDays(TODAY, -1),
			place: 3,
		});
		expect(
			await applyLaunchDatePaid(
				order({ id: "order_3", onboardToken: "key-3" }),
				NOW
			)
		).toBe("unplaced");
		expect(over.place).toBeUndefined();
	});
});

describe("two payments of one project", () => {
	it("keeps both: the second waits for a day of its own", async () => {
		// The first checkout was canceled here, but stayed open in a tab.
		const first = launch({ status: "canceled", place: undefined });
		first.openFor = undefined;
		const second = launch({ checkoutKey: "key-2", place: 1 });
		await applyLaunchDatePaid(
			order({ id: "order_2", onboardToken: "key-2" }),
			NOW
		);
		expect(await applyLaunchDatePaid(order(), NOW)).toBe("unplaced");
		expect(second).toMatchObject({
			polarOrderId: "order_2",
			status: "scheduled",
		});
		expect(first).toMatchObject({
			polarOrderId: "order_1",
			status: "unplaced",
		});
	});

	it("does not count a launch whose day is over as an open one", async () => {
		launch({
			checkoutKey: undefined,
			day: addLaunchDays(TODAY, -1),
			lane: "free",
			status: "scheduled",
		});
		const row = launch({ status: "expired", place: undefined });
		row.openFor = undefined;
		expect(await applyLaunchDatePaid(order(), NOW)).toBe("scheduled");
		expect(row).toMatchObject({ day: DAY, openFor: PROJECT });
	});
});

describe("a refunded launch day", () => {
	const refund = (overrides: Doc = {}) =>
		order({ status: "refunded", ...overrides });

	it("leaves its day by the verified event, and the place is free", async () => {
		const row = launch();
		await applyLaunchDatePaid(order(), NOW);
		await applyVerifiedPolarEvent({
			type: "order.refunded",
			data: {
				id: "order_1",
				status: "refunded",
				product_id: PRODUCT,
				metadata: { type: "launch-date", onboardToken: "key-1" },
			},
		});
		expect(row.status).toBe("canceled");
		expect(row.place).toBeUndefined();
		expect(row.openFor).toBeUndefined();
		expect(await applyLaunchDatePaid(order(), NOW)).toBe("already_applied");
		expect(row.status).toBe("canceled");
	});

	it("gives nothing when the payment event comes after the refund", async () => {
		const row = launch();
		expect(await applyLaunchDateRefunded(refund(), NOW)).toBe("canceled");
		expect(await applyLaunchDatePaid(order(), NOW)).toBe("already_applied");
		expect(row.status).toBe("canceled");
	});

	it("keeps the launch for a part refund, another order and a past day", async () => {
		const row = launch();
		await applyLaunchDatePaid(order(), NOW);
		for (const overrides of [
			{ status: "partially_refunded" },
			{ id: "order_2" },
			{ onboardToken: "key-2" },
		]) {
			expect(await applyLaunchDateRefunded(refund(overrides), NOW)).toBe(
				"ignored"
			);
		}
		row.day = addLaunchDays(TODAY, -1);
		expect(await applyLaunchDateRefunded(refund(), NOW)).toBe("ignored");
		expect(row.status).toBe("scheduled");
	});
});
