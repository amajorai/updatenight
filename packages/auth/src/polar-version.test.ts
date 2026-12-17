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

const { polarClient, withAccountMetadata } = await import("./lib/payments");

test("every request of the auth plugin's client names the API version", async () => {
	await polarClient.customers
		.list({ email: "a@example.com" })
		.catch(() => null);
	await withAccountMetadata(polarClient)
		.checkouts.create({ products: ["product"], externalCustomerId: "user" })
		.catch(() => null);

	expect(
		sent.map((request) => [
			new URL(request.url).pathname,
			request.headers.get("Polar-Version"),
		])
	).toEqual([
		["/v1/customers/", "2026-10"],
		["/v1/checkouts/", "2026-10"],
	]);
});
