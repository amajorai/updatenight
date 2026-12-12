import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SPONSORSHIP_TIERS } from "@updatenight/config";
import { SPONSOR_PLANS } from "@updatenight/config/sponsor-plans";

// The docs write the sponsor prices out, so they are checked against the
// tiers the checkout sells: a price changed in one place fails here.
function doc(path: string): string {
	return readFileSync(
		join(import.meta.dirname, "../../../content/docs", path),
		"utf8"
	);
}

describe("sponsor prices in the docs", () => {
	test("the pricing page names each plan at its price", () => {
		const pricing = doc("user-guide/pricing.mdx");
		for (const plan of SPONSOR_PLANS) {
			expect(pricing).toContain(`### ${plan.name}: ${plan.priceText}`);
		}
		expect(pricing).toContain(
			`There are ${SPONSORSHIP_TIERS.starter.maxSlots} places per kind.`
		);
	});

	test("the API and settings pages give the same prices", () => {
		const billing = doc("api/billing.mdx");
		const settings = doc("self-hosting/environment.mdx");
		for (const plan of SPONSOR_PLANS) {
			const row = `| \`${plan.slot}\` | ${plan.name} | ${plan.priceText}`;
			expect(billing).toContain(row);
			expect(settings).toContain(`for the ${plan.name} (${plan.priceText}`);
		}
	});

	test("no page sells the old prices", () => {
		const makers = [
			doc("user-guide/pricing.mdx").split("## For makers")[1] ?? "",
			doc("api/billing.mdx"),
		].join("\n");
		for (const old of ["$149 per month", "$349", "$749", "$299"]) {
			expect(makers).not.toContain(old);
		}
	});
});
