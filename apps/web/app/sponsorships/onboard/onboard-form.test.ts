import { describe, expect, test } from "bun:test";
import { filledFields } from "./onboard-form";

describe("the sponsor setup form", () => {
	test("sends only the fields that were filled in, trimmed", () => {
		expect(
			filledFields({
				adCopy: "",
				companyName: " Vector Co ",
				ctaText: "  ",
				ctaUrl: "",
				logoUrl: "",
				websiteUrl: "https://vector.example.test",
			})
		).toEqual({
			companyName: "Vector Co",
			websiteUrl: "https://vector.example.test",
		});
	});
});
