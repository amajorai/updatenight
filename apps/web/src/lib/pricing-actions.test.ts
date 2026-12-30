import { describe, expect, it, mock } from "bun:test";
import {
	checkoutProblem,
	createTierCheckout,
	isSoldOut,
} from "./pricing-actions";

const TRY_AGAIN = "Checkout could not start. Please try again.";

function answers(status: number, body: string) {
	return mock(
		async (_url: string, _init?: RequestInit) => new Response(body, { status })
	);
}

/** The error a buyer's page gets for this answer of the server. */
async function failure(status: number, body: unknown): Promise<unknown> {
	const text = typeof body === "string" ? body : JSON.stringify(body);
	try {
		await createTierCheckout(
			"lifetime",
			"yearly",
			answers(status, text) as unknown as typeof fetch
		);
	} catch (error) {
		return error;
	}
	throw new Error("The checkout started.");
}

describe("createTierCheckout", () => {
	it("sends the plan and gives the checkout address", async () => {
		const fetcher = answers(200, '{"url":"https://sandbox.polar.sh/c/1"}');
		const url = await createTierCheckout(
			"pro",
			"monthly",
			fetcher as unknown as typeof fetch
		);

		expect(url).toBe("https://sandbox.polar.sh/c/1");
		const [address, init] = fetcher.mock.calls[0] ?? [];
		expect(address).toEndWith("/api/billing/checkout");
		expect(init?.credentials).toBe("include");
		expect(JSON.parse(String(init?.body))).toEqual({
			period: "monthly",
			tier: "pro",
		});
	});
});

describe("checkoutProblem", () => {
	it("says the server's reason when trying again cannot help", async () => {
		const soldOut = await failure(409, {
			error: "Founding Lifetime is sold out.",
			reason: "sold_out",
		});
		expect(checkoutProblem(soldOut)).toBe("Founding Lifetime is sold out.");
		expect(isSoldOut(soldOut)).toBe(true);

		const notSold = await failure(400, { error: "This plan is not for sale." });
		expect(checkoutProblem(notSold)).toBe("This plan is not for sale.");
		expect(isSoldOut(notSold)).toBe(false);

		const notReady = await failure(503, {
			error: "Checkout is not configured for this plan.",
			reason: "not_configured",
		});
		expect(checkoutProblem(notReady)).toBe(
			"Checkout is not configured for this plan."
		);
	});

	it("asks a member whose session ended to sign in", async () => {
		const error = await failure(401, { error: "Unauthorized" });
		expect(checkoutProblem(error)).toContain("Sign in again");
	});

	it("asks to try again for a failure that can pass", async () => {
		const failures = [
			await failure(502, { error: "Checkout failed" }),
			await failure(500, "Internal Server Error"),
			await failure(200, {}),
			new TypeError("Failed to fetch"),
		];
		for (const error of failures) {
			expect(checkoutProblem(error)).toBe(TRY_AGAIN);
			expect(isSoldOut(error)).toBe(false);
		}
	});
});
