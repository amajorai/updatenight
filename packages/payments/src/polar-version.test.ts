import { afterAll, expect, mock, test } from "bun:test";

// The real Polar SDK with the network replaced, so this reads the request
// that would leave the server. Other tests replace the SDK itself.
mock.module("@updatenight/env/server", () => ({
	env: { NODE_ENV: "test", POLAR_ACCESS_TOKEN: "test-polar-token" },
}));

const sent: Request[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: Request) => {
	sent.push(input);
	return Promise.resolve(Response.json({ detail: "stop" }, { status: 401 }));
}) as unknown as typeof fetch;
afterAll(() => {
	globalThis.fetch = realFetch;
});

process.env.POLAR_PRODUCT_SPONSOR_STARTER = "sponsor-starter-product";
const { createSponsorshipCheckout } = await import("./index.ts");

test("every request of the billing client names the API version", async () => {
	await createSponsorshipCheckout(
		"starter",
		"onboard-token",
		"https://example.com/success"
	).catch(() => null);

	expect(sent.length).toBeGreaterThan(0);
	expect(sent.at(-1)?.url).toContain("/v1/checkouts/");
	for (const request of sent) {
		expect(request.headers.get("Polar-Version")).toBe("2026-10");
	}
});
