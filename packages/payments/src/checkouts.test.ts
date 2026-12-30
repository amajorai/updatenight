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
	discountCreate,
	discountList,
	discountUpdate,
	payments,
	polarOptions,
	resetPlanPayments,
	restorePlanPayments,
} from "./plan-payments.fixtures.ts";

beforeEach(resetPlanPayments);

afterEach(() => {
	setSystemTime();
});

afterAll(restorePlanPayments);

// POLAR_SANDBOX picks the server for this package and for the Better Auth
// plugin in packages/auth alike (packages/config/src/polar.ts).
describe("the Polar server of the billing routes", () => {
	const saved = {
		nodeEnv: process.env.NODE_ENV,
		sandbox: process.env.POLAR_SANDBOX,
	};
	const restore = (key: string, value: string | undefined) => {
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	};
	const serverFor = async (
		nodeEnv: string | undefined,
		sandbox: string | undefined
	) => {
		restore("NODE_ENV", nodeEnv);
		restore("POLAR_SANDBOX", sandbox);
		polarOptions.length = 0;
		await payments.createCheckout("user-1", "pro", "yearly");
		return polarOptions.map((options) => options.server);
	};

	afterEach(() => {
		restore("NODE_ENV", saved.nodeEnv);
		restore("POLAR_SANDBOX", saved.sandbox);
	});

	it("talks to live Polar in production with the settings it has today", async () => {
		expect(await serverFor("production", "false")).toEqual(["production"]);
		expect(await serverFor("production", undefined)).toEqual(["production"]);
	});

	it("follows POLAR_SANDBOX whatever NODE_ENV says", async () => {
		expect(await serverFor("production", "true")).toEqual(["sandbox"]);
		expect(await serverFor("development", "true")).toEqual(["sandbox"]);
		expect(await serverFor("development", "false")).toEqual(["production"]);
	});

	it("never reaches live Polar outside production without POLAR_SANDBOX", async () => {
		expect(await serverFor("development", undefined)).toEqual(["sandbox"]);
		expect(await serverFor("test", undefined)).toEqual(["sandbox"]);
		expect(await serverFor(undefined, undefined)).toEqual(["sandbox"]);
	});
});

describe("plans that can be checked out", () => {
	it("sells Pro monthly, Pro yearly and Lifetime from the server's product ids", async () => {
		await payments.createCheckout("user-1", "pro", "monthly");
		await payments.createCheckout("user-1", "pro", "yearly");
		await payments.createCheckout("user-1", "lifetime");

		expect(checkoutCreate.mock.calls.map(([input]) => input.products)).toEqual([
			["pro-monthly-product"],
			["pro-yearly-product"],
			["lifetime-product"],
		]);
		for (const [input] of checkoutCreate.mock.calls) {
			expect(input.externalCustomerId).toBe("user-1");
			// The paying account, so the plan reaches it even when Polar puts
			// the order on an older customer of the same email.
			expect(input.metadata).toEqual({ userId: "user-1" });
		}
	});

	it("does not sell Studio, Team or anything else, although their products are configured", async () => {
		for (const tier of [
			"studio",
			"team",
			"free",
			"project-pack",
			"enterprise",
			"PRO",
			"__proto__",
			"constructor",
			"",
		]) {
			for (const period of ["monthly", "yearly"] as const) {
				await expect(
					payments.createCheckout("user-1", tier, period)
				).rejects.toBeInstanceOf(payments.CheckoutNotAvailableError);
			}
		}
		await expect(
			payments.createCheckout("user-1", "lifetime", "monthly")
		).rejects.toBeInstanceOf(payments.CheckoutNotAvailableError);
		expect(checkoutCreate).not.toHaveBeenCalled();
	});

	it("answers not configured without calling Polar when a product id is missing", async () => {
		for (const blank of [undefined, "", "   "]) {
			if (blank === undefined) {
				delete process.env.POLAR_PRODUCT_PRO;
			} else {
				process.env.POLAR_PRODUCT_PRO = blank;
			}
			await expect(
				payments.createCheckout("user-1", "pro", "yearly")
			).rejects.toBeInstanceOf(payments.CheckoutNotConfiguredError);
		}
		expect(checkoutCreate).not.toHaveBeenCalled();
		expect(discountList).not.toHaveBeenCalled();
	});

	it("answers not configured without calling Polar when there is no access token", async () => {
		delete process.env.POLAR_ACCESS_TOKEN;

		await expect(
			payments.createCheckout("user-1", "pro", "yearly")
		).rejects.toBeInstanceOf(payments.CheckoutNotConfiguredError);
		await expect(
			payments.createSponsorshipCheckout(
				"starter",
				"onboard-1",
				"http://localhost:3001/sponsorships/onboard"
			)
		).rejects.toBeInstanceOf(payments.CheckoutNotConfiguredError);
		expect(checkoutCreate).not.toHaveBeenCalled();
	});
});

describe("Black Friday and Cyber Monday checkout", () => {
	const blackFriday = new Date("2026-11-27T15:00:00.000Z");

	it("applies the deal to a lifetime checkout during the window", async () => {
		setSystemTime(blackFriday);

		await payments.createCheckout("user-1", "lifetime");

		expect(checkoutCreate).toHaveBeenCalledTimes(1);
		expect(checkoutCreate).toHaveBeenCalledWith({
			discountId: "discount-seasonal",
			externalCustomerId: "user-1",
			metadata: { userId: "user-1" },
			products: ["lifetime-product"],
			successUrl: "http://localhost:3001/success",
		});
	});

	it("applies the deal to a monthly plan but not to the yearly plan", async () => {
		setSystemTime(blackFriday);

		await payments.createCheckout("user-1", "pro", "monthly");
		await payments.createCheckout("user-1", "pro", "yearly");

		expect(checkoutCreate).toHaveBeenNthCalledWith(1, {
			discountId: "discount-seasonal",
			externalCustomerId: "user-1",
			metadata: { userId: "user-1" },
			products: ["pro-monthly-product"],
			successUrl: "http://localhost:3001/success",
		});
		expect(checkoutCreate).toHaveBeenNthCalledWith(2, {
			externalCustomerId: "user-1",
			metadata: { userId: "user-1" },
			products: ["pro-yearly-product"],
			successUrl: "http://localhost:3001/success",
		});
	});

	it("applies the deal to the first month of a sponsorship", async () => {
		setSystemTime(blackFriday);

		await payments.createSponsorshipCheckout(
			"starter",
			"onboard-1",
			"http://localhost:3001/sponsorships/onboard"
		);

		expect(checkoutCreate).toHaveBeenCalledWith({
			discountId: "discount-seasonal",
			metadata: {
				type: "sponsorship",
				slot: "starter",
				onboardToken: "onboard-1",
			},
			products: ["sponsor-starter-product"],
			successUrl: "http://localhost:3001/sponsorships/onboard",
		});
	});

	it("charges list price outside the window without asking Polar", async () => {
		await payments.createCheckout("user-1", "lifetime");

		expect(discountList).not.toHaveBeenCalled();
		expect(checkoutCreate).toHaveBeenCalledWith({
			externalCustomerId: "user-1",
			metadata: { userId: "user-1" },
			products: ["lifetime-product"],
			successUrl: "http://localhost:3001/success",
		});
	});

	it("still sells at list price when Polar refuses the discount", async () => {
		setSystemTime(blackFriday);
		checkoutCreate.mockImplementationOnce(() => {
			throw new Error("Discount is not redeemable");
		});

		const checkout = await payments.createCheckout("user-1", "lifetime");

		expect(checkoutCreate).toHaveBeenCalledTimes(2);
		expect(checkoutCreate).toHaveBeenLastCalledWith({
			externalCustomerId: "user-1",
			metadata: { userId: "user-1" },
			products: ["lifetime-product"],
			successUrl: "http://localhost:3001/success",
		});
		expect(checkout.url).toBe("https://checkout.example.test/project-pack");
	});

	it("never changes the Polar discount from a checkout that matches it", async () => {
		setSystemTime(blackFriday);

		await payments.createCheckout("user-1", "lifetime");

		expect(discountCreate).not.toHaveBeenCalled();
		expect(discountUpdate).not.toHaveBeenCalled();
	});
});
