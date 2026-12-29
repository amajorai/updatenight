import { describe, expect, it } from "bun:test";
import { DomainRating, DomainRatingCheck } from "./domain-rating.model";

describe("domain rating indexes", () => {
	it("keeps one score and one check per domain and day", () => {
		for (const model of [DomainRating, DomainRatingCheck]) {
			const index = model.schema
				.indexes()
				.find(
					([keys]) =>
						JSON.stringify(keys) === JSON.stringify({ domain: 1, day: 1 })
				);
			expect(index?.[1]).toMatchObject({ unique: true });
		}
	});

	it("takes no score record without a score", () => {
		const record = new DomainRating({ day: "2026-12-12", domain: "a.example" });
		expect(record.validateSync()?.errors.score).toBeDefined();
	});
});
