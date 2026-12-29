import { describe, expect, it } from "bun:test";
import { DealFormError } from "./deal-form.ts";
import { proposalMerchant, proposalState } from "./deal-proposal.ts";

const NOW = new Date("2027-11-01T00:00:00.000Z");
const LATER = new Date("2027-11-30T00:00:00.000Z");

function fieldOf(run: () => unknown): string | undefined {
	try {
		run();
	} catch (error) {
		return error instanceof DealFormError ? error.field : "other";
	}
	return;
}

describe("proposalMerchant", () => {
	it("keeps the name on one line and the website without its query", () => {
		expect(
			proposalMerchant({
				merchantName: " Acme \n Notes ",
				merchantUrl: "https://www.acme.com/pricing?ref=me",
			})
		).toEqual({ name: "Acme Notes", url: "https://www.acme.com/pricing" });
	});

	it("refuses an address that is not a plain https website", () => {
		for (const merchantUrl of [
			"acme.com",
			"http://acme.com",
			"https://user:pass@acme.com",
			"https://acme.com:8443",
			"https://127.0.0.1",
			"https://localhost",
			"javascript:alert(1)",
		]) {
			expect(
				fieldOf(() => proposalMerchant({ merchantName: "Acme", merchantUrl }))
			).toBe("merchantUrl");
		}
	});

	it("refuses a name with control characters", () => {
		expect(
			fieldOf(() =>
				proposalMerchant({
					merchantName: "Acme\u0000",
					merchantUrl: "https://acme.com",
				})
			)
		).toBe("merchantName");
	});
});

describe("proposalState", () => {
	it("says where a proposal stands", () => {
		const deal = { endsAt: LATER, status: "draft" };
		expect(proposalState(deal, NOW)).toBe("review");
		expect(proposalState({ ...deal, status: "published" }, NOW)).toBe("live");
		expect(proposalState({ ...deal, status: "expired" }, NOW)).toBe("ended");
		expect(proposalState({ ...deal, status: "published" }, LATER)).toBe(
			"ended"
		);
		expect(proposalState({ ...deal, rejectedAt: NOW }, NOW)).toBe("refused");
	});
});
