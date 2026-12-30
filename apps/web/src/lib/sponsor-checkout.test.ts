import { describe, expect, mock, test } from "bun:test";
import {
	RefusedError,
	refusedText,
	requestSponsorCheckout,
} from "./sponsor-checkout";

function fakeFetch(status: number, body: unknown) {
	return mock(
		async (_url: string, _init?: RequestInit) =>
			new Response(JSON.stringify(body), { status })
	);
}

describe("sponsor checkout from the advertise page", () => {
	test("sends the kind the buyer picked for a category placement", async () => {
		const fetcher = fakeFetch(200, { url: "https://sandbox.polar.sh/c/1" });
		const url = await requestSponsorCheckout({
			base: "https://api.test",
			fetcher: fetcher as unknown as typeof fetch,
			kind: "mcp",
			slot: "starter",
		});
		expect(url).toBe("https://sandbox.polar.sh/c/1");
		const [address, init] = fetcher.mock.calls[0] ?? [];
		expect(address).toBe("https://api.test/api/sponsorships/checkout");
		expect(JSON.parse(String(init?.body))).toEqual({
			slot: "starter",
			kind: "mcp",
		});
	});

	test("sends only the slot for the other placements", async () => {
		for (const slot of ["spotlight", "platinum"] as const) {
			const fetcher = fakeFetch(200, { url: "https://sandbox.polar.sh/c/2" });
			await requestSponsorCheckout({
				base: "",
				fetcher: fetcher as unknown as typeof fetch,
				kind: "tool",
				slot,
			});
			const [, init] = fetcher.mock.calls[0] ?? [];
			expect(JSON.parse(String(init?.body))).toEqual({ slot });
		}
	});

	test("shows the reason the API gave", async () => {
		const fetcher = fakeFetch(409, {
			error: "No slots available for this tier",
		});
		await expect(
			requestSponsorCheckout({
				base: "",
				fetcher: fetcher as unknown as typeof fetch,
				slot: "platinum",
			})
		).rejects.toThrow("No slots available for this tier");
	});

	test("fails plainly when the answer has no address", async () => {
		const fetcher = fakeFetch(200, {});
		await expect(
			requestSponsorCheckout({
				base: "",
				fetcher: fetcher as unknown as typeof fetch,
				slot: "spotlight",
			})
		).rejects.toThrow("Checkout failed");
	});

	test("never shows the browser's own error text", () => {
		const fallback = "Checkout failed. Please try again.";
		expect(refusedText(new TypeError("Failed to fetch"), fallback)).toBe(
			fallback
		);
		expect(refusedText(new RefusedError("Sold out"), fallback)).toBe(
			"Sold out"
		);
	});
});
