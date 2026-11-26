import { expect, it, mock } from "bun:test";

const apiPost = mock(async (_path: string, _body: unknown) => ({
	url: "https://checkout.example.test/session-1",
}));
mock.module("./api", () => ({ apiPost }));

const { createProjectPackCheckout, createTierCheckout } = await import(
	"./pricing-actions.ts"
);

it("starts checkout through the authenticated billing API with the selected plan", async () => {
	apiPost.mockClear();
	const result = await createTierCheckout("pro", "monthly");

	expect(apiPost).toHaveBeenCalledWith("/api/billing/checkout", {
		period: "monthly",
		tier: "pro",
	});
	expect(result.url).toBe("https://checkout.example.test/session-1");
});

it("starts Project Pack checkout through its dedicated billing route", async () => {
	apiPost.mockClear();
	const result = await createProjectPackCheckout();

	expect(apiPost).toHaveBeenCalledWith("/api/billing/project-pack/checkout");
	expect(result.url).toBe("https://checkout.example.test/session-1");
});
