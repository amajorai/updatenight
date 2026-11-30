import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { seasonalDealsForYear } from "./seasonal-deals.ts";
import {
	getSeasonalOffer,
	resetSeasonalDiscountCache,
	type SeasonalDiscountClient,
	seasonalDealProducts,
	seasonalDiscountIdFor,
	syncSeasonalDiscount,
} from "./seasonal-discounts.ts";

const PRODUCT_KEYS = [
	"POLAR_PRODUCT_LIFETIME",
	"POLAR_PRODUCT_PRO",
	"POLAR_PRODUCT_PRO_MONTHLY",
	"POLAR_PRODUCT_STUDIO",
	"POLAR_PRODUCT_STUDIO_MONTHLY",
	"POLAR_PRODUCT_SPONSOR_STARTER",
	"POLAR_PRODUCT_SPONSOR_NEWSLETTER",
	"POLAR_PRODUCT_SPONSOR_PLATINUM",
	"POLAR_PRODUCT_SPONSOR_SPOTLIGHT",
	"POLAR_ORGANIZATION_ID",
] as const;
const originalEnv = Object.fromEntries(
	PRODUCT_KEYS.map((key) => [key, process.env[key]])
);
const originalConsoleError = console.error;

const [blackFriday, cyberMonday] = seasonalDealsForYear(2026);
const duringBlackFriday = new Date("2026-11-27T15:00:00Z");
const duringCyberMonday = new Date("2026-11-30T15:00:00Z");
const DEAL_PRODUCTS = [
	"lifetime-product",
	"pro-monthly-product",
	"studio-monthly-product",
	"sponsor-starter-product",
	"sponsor-newsletter-product",
	"sponsor-platinum-product",
	"sponsor-spotlight-product",
];

interface StoredDiscount {
	basisPoints?: number;
	code: string | null;
	duration: string;
	endsAt: Date | null;
	id: string;
	products: { id: string }[];
	startsAt: Date | null;
	type: string;
}

let stored: StoredDiscount[] = [];
// The SDK returns pages that are read with `for await`; an array serves.
const list = mock((_request: Record<string, unknown>) =>
	Promise.resolve([{ result: { items: stored } }])
);
const create = mock((input: Record<string, unknown>) => {
	const discount = {
		...(input as unknown as StoredDiscount),
		id: `discount-${stored.length + 1}`,
		products: (input.products as string[]).map((id) => ({ id })),
	};
	stored.push(discount);
	return Promise.resolve(discount);
});
const update = mock(
	(request: { discountUpdate: Record<string, unknown>; id: string }) => {
		const discount = stored.find((item) => item.id === request.id);
		if (!discount) {
			return Promise.reject(new Error("not found"));
		}
		const { products, ...rest } = request.discountUpdate;
		Object.assign(discount, rest);
		if (products) {
			discount.products = (products as string[]).map((id) => ({ id }));
		}
		return Promise.resolve(discount);
	}
);
const polar = {
	discounts: { list, create, update },
} as unknown as SeasonalDiscountClient;

function storedDeal(overrides: Partial<StoredDiscount> = {}): StoredDiscount {
	return {
		id: "discount-existing",
		code: "BF30",
		type: "percentage",
		duration: "once",
		basisPoints: 3000,
		startsAt: blackFriday.startsAt,
		endsAt: blackFriday.endsAt,
		products: DEAL_PRODUCTS.map((id) => ({ id })),
		...overrides,
	};
}

beforeEach(() => {
	stored = [];
	list.mockClear();
	create.mockClear();
	update.mockClear();
	resetSeasonalDiscountCache();
	console.error = mock(() => undefined);
	process.env.POLAR_PRODUCT_LIFETIME = "lifetime-product";
	process.env.POLAR_PRODUCT_PRO = "pro-yearly-product";
	process.env.POLAR_PRODUCT_PRO_MONTHLY = "pro-monthly-product";
	process.env.POLAR_PRODUCT_STUDIO = "studio-yearly-product";
	process.env.POLAR_PRODUCT_STUDIO_MONTHLY = "studio-monthly-product";
	process.env.POLAR_PRODUCT_SPONSOR_STARTER = "sponsor-starter-product";
	process.env.POLAR_PRODUCT_SPONSOR_NEWSLETTER = "sponsor-newsletter-product";
	process.env.POLAR_PRODUCT_SPONSOR_PLATINUM = "sponsor-platinum-product";
	process.env.POLAR_PRODUCT_SPONSOR_SPOTLIGHT = "sponsor-spotlight-product";
	process.env.POLAR_ORGANIZATION_ID = "";
});

afterAll(() => {
	console.error = originalConsoleError;
	for (const key of PRODUCT_KEYS) {
		const value = originalEnv[key];
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	}
});

describe("products in the seasonal deals", () => {
	it("covers the lifetime plan, every monthly plan and the 30 day listing", () => {
		expect(seasonalDealProducts()).toEqual({
			lifetime: ["lifetime-product"],
			firstMonth: [
				"pro-monthly-product",
				"studio-monthly-product",
				"sponsor-starter-product",
				"sponsor-newsletter-product",
				"sponsor-platinum-product",
				"sponsor-spotlight-product",
			],
		});
	});

	it("leaves out yearly plans", () => {
		const { lifetime, firstMonth } = seasonalDealProducts();
		const all = [...lifetime, ...firstMonth];
		expect(all).not.toContain("pro-yearly-product");
		expect(all).not.toContain("studio-yearly-product");
	});

	it("ignores products that are not configured", () => {
		expect(seasonalDealProducts({ POLAR_PRODUCT_LIFETIME: "  " })).toEqual({
			lifetime: [],
			firstMonth: [],
		});
	});
});

describe("public seasonal offer", () => {
	it("describes the running deal without any Polar identifier", () => {
		expect(getSeasonalOffer(duringBlackFriday)).toEqual({
			code: "BF30",
			name: "Black Friday",
			percentOff: 30,
			startsAt: "2026-11-26T10:00:00.000Z",
			endsAt: "2026-11-30T12:00:00.000Z",
			lastDay: "2026-11-29",
			lifetime: true,
			firstMonth: true,
		});
		expect(getSeasonalOffer(duringCyberMonday)?.code).toBe("CM30");
	});

	it("is empty outside the windows and when nothing is for sale", () => {
		expect(getSeasonalOffer(new Date("2026-08-01T00:00:00Z"))).toBeNull();
		expect(getSeasonalOffer(duringBlackFriday, {})).toBeNull();
	});
});

describe("Polar discount sync", () => {
	it("creates a 30% once-only code for the deal products and window", async () => {
		const synced = await syncSeasonalDiscount(
			polar,
			blackFriday,
			DEAL_PRODUCTS
		);

		expect(create).toHaveBeenCalledTimes(1);
		expect(create).toHaveBeenCalledWith({
			name: "Black Friday 30% off",
			code: "BF30",
			type: "percentage",
			basisPoints: 3000,
			duration: "once",
			startsAt: blackFriday.startsAt,
			endsAt: blackFriday.endsAt,
			products: DEAL_PRODUCTS,
			metadata: { managed_by: "updatenight-seasonal-deals" },
		});
		expect(synced?.id).toBe("discount-1");
		expect(update).not.toHaveBeenCalled();
	});

	it("never creates a code without products, which would cover everything", async () => {
		expect(await syncSeasonalDiscount(polar, blackFriday, [])).toBeNull();
		expect(list).not.toHaveBeenCalled();
		expect(create).not.toHaveBeenCalled();
	});

	it("passes the organization when one is configured", async () => {
		await syncSeasonalDiscount(polar, cyberMonday, DEAL_PRODUCTS, "org-1");

		expect(list).toHaveBeenCalledWith({ limit: 100, organizationId: "org-1" });
		expect(create.mock.calls[0]?.[0]).toMatchObject({
			code: "CM30",
			organizationId: "org-1",
		});
	});

	it("leaves a code alone that already matches", async () => {
		stored = [storedDeal()];

		const synced = await syncSeasonalDiscount(
			polar,
			blackFriday,
			DEAL_PRODUCTS
		);

		expect(synced?.id).toBe("discount-existing");
		expect(create).not.toHaveBeenCalled();
		expect(update).not.toHaveBeenCalled();
	});

	it("moves last year's code to this year's window", async () => {
		const [lastYear] = seasonalDealsForYear(2025);
		stored = [
			storedDeal({ startsAt: lastYear.startsAt, endsAt: lastYear.endsAt }),
		];

		const synced = await syncSeasonalDiscount(
			polar,
			blackFriday,
			DEAL_PRODUCTS
		);

		expect(synced?.id).toBe("discount-existing");
		expect(create).not.toHaveBeenCalled();
		expect(update).toHaveBeenCalledWith({
			id: "discount-existing",
			discountUpdate: {
				startsAt: blackFriday.startsAt,
				endsAt: blackFriday.endsAt,
			},
		});
	});

	it("adds missing products and keeps the ones attached by hand", async () => {
		stored = [
			storedDeal({
				products: [{ id: "other-company-product" }, { id: "lifetime-product" }],
			}),
		];

		const synced = await syncSeasonalDiscount(
			polar,
			blackFriday,
			DEAL_PRODUCTS
		);

		expect(update).toHaveBeenCalledWith({
			id: "discount-existing",
			discountUpdate: {
				products: ["other-company-product", ...DEAL_PRODUCTS],
			},
		});
		expect(synced?.productIds.has("pro-monthly-product")).toBe(true);
	});

	it("does not narrow a code that covers the whole organization", async () => {
		stored = [storedDeal({ products: [] })];

		const synced = await syncSeasonalDiscount(
			polar,
			blackFriday,
			DEAL_PRODUCTS
		);

		expect(update).not.toHaveBeenCalled();
		expect(synced?.productIds.has("lifetime-product")).toBe(true);
	});

	it("refuses a code whose terms were changed in Polar", async () => {
		for (const changed of [
			{ basisPoints: 5000 },
			{ duration: "forever" },
			{ type: "fixed", basisPoints: undefined },
		]) {
			stored = [storedDeal(changed)];
			await expect(
				syncSeasonalDiscount(polar, blackFriday, DEAL_PRODUCTS)
			).rejects.toThrow("other terms");
		}
		expect(create).not.toHaveBeenCalled();
		expect(update).not.toHaveBeenCalled();
	});

	it("matches the code without regard to case and ignores other codes", async () => {
		stored = [
			storedDeal({ id: "other", code: "RYU10", basisPoints: 1000 }),
			storedDeal({ id: "no-code", code: null }),
			storedDeal({ id: "lowercase", code: "bf30" }),
		];

		const synced = await syncSeasonalDiscount(
			polar,
			blackFriday,
			DEAL_PRODUCTS
		);

		expect(synced?.id).toBe("lowercase");
		expect(create).not.toHaveBeenCalled();
	});
});

describe("discount for a checkout", () => {
	it("applies the deal to the lifetime plan and to monthly plans", async () => {
		for (const product of DEAL_PRODUCTS) {
			expect(
				await seasonalDiscountIdFor(polar, product, duringBlackFriday)
			).toBe("discount-1");
		}
		// One sync per window, however many checkouts follow.
		expect(list).toHaveBeenCalledTimes(1);
		expect(create).toHaveBeenCalledTimes(1);
	});

	it("uses the Cyber Monday code on Cyber Monday", async () => {
		await seasonalDiscountIdFor(polar, "lifetime-product", duringCyberMonday);

		expect(create.mock.calls[0]?.[0]).toMatchObject({
			code: "CM30",
			startsAt: cyberMonday.startsAt,
			endsAt: cyberMonday.endsAt,
		});
	});

	it("gives yearly plans and unknown products no discount", async () => {
		for (const product of [
			"pro-yearly-product",
			"studio-yearly-product",
			"some-other-product",
			"",
		]) {
			expect(
				await seasonalDiscountIdFor(polar, product, duringBlackFriday)
			).toBeNull();
		}
		expect(list).not.toHaveBeenCalled();
	});

	it("does nothing outside the windows", async () => {
		expect(
			await seasonalDiscountIdFor(
				polar,
				"lifetime-product",
				new Date("2026-11-20T00:00:00Z")
			)
		).toBeNull();
		expect(
			await seasonalDiscountIdFor(
				polar,
				"lifetime-product",
				new Date("2026-12-02T00:00:00Z")
			)
		).toBeNull();
		expect(list).not.toHaveBeenCalled();
	});

	it("falls back to list price when Polar cannot be reached, then retries", async () => {
		list.mockImplementationOnce(() => {
			throw new Error("token lacks discounts:read");
		});

		expect(
			await seasonalDiscountIdFor(polar, "lifetime-product", duringBlackFriday)
		).toBeNull();
		// Within five minutes the failed sync is not repeated on every checkout.
		expect(
			await seasonalDiscountIdFor(
				polar,
				"lifetime-product",
				new Date(duringBlackFriday.getTime() + 60 * 1000)
			)
		).toBeNull();
		expect(list).toHaveBeenCalledTimes(1);

		expect(
			await seasonalDiscountIdFor(
				polar,
				"lifetime-product",
				new Date(duringBlackFriday.getTime() + 6 * 60 * 1000)
			)
		).toBe("discount-1");
		expect(list).toHaveBeenCalledTimes(2);
	});

	it("does not apply a code whose terms were changed", async () => {
		stored = [storedDeal({ basisPoints: 9000 })];

		expect(
			await seasonalDiscountIdFor(polar, "lifetime-product", duringBlackFriday)
		).toBeNull();
		expect(update).not.toHaveBeenCalled();
	});
});
