import { describe, expect, it } from "bun:test";
import {
	SecurityAdvisory,
	SecurityFeedState,
} from "./security-advisory.model.ts";

const advisory = {
	ghsaId: "GHSA-aaaa-bbbb-cccc",
	title: "A problem",
	severity: "high",
	publishedAt: new Date("2026-12-01T00:00:00Z"),
	updatedAt: new Date("2026-12-02T00:00:00Z"),
};

describe("the security advisory model", () => {
	it("keeps one record per advisory and one state per feed", () => {
		expect(SecurityAdvisory.schema.indexes()).toContainEqual([
			{ ghsaId: 1 },
			expect.objectContaining({ unique: true }),
		]);
		expect(SecurityFeedState.schema.indexes()).toContainEqual([
			{ key: 1 },
			expect.objectContaining({ unique: true }),
		]);
	});

	it("starts listed, not exploited and without entries", () => {
		const row = new SecurityAdvisory(advisory);
		expect(row.validateSync()).toBeUndefined();
		expect(row.withdrawnAt).toBeNull();
		expect(row.exploited).toBe(false);
		expect(row.entries).toHaveLength(0);
	});

	it("refuses a severity it does not know", () => {
		const row = new SecurityAdvisory({ ...advisory, severity: "awful" });
		expect(row.validateSync()?.errors.severity).toBeDefined();
	});
});
