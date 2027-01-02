import { describe, expect, test } from "bun:test";
import {
	SPONSORSHIP_COLUMNS,
	takesTool,
	toolLabel,
} from "./sponsorships-columns";

const ENTRY_ID = "a".repeat(24);

describe("the Tool column of the sponsor list", () => {
	test("marks a running place that shows nothing yet", () => {
		for (const slot of ["starter", "spotlight"]) {
			expect(toolLabel({ slot, status: "active" })).toBe("No tool yet");
			expect(toolLabel({ entryId: null, slot, status: "active" })).toBe(
				"No tool yet"
			);
			expect(toolLabel({ entryId: ENTRY_ID, slot, status: "active" })).toBe(
				"Linked"
			);
		}
	});

	test("does not mark a place that needs none or does not run", () => {
		expect(toolLabel({ slot: "platinum", status: "active" })).toBe("None");
		expect(toolLabel({ slot: "deal-main", status: "active" })).toBe("None");
		for (const status of ["pending", "canceled", "expired"]) {
			expect(toolLabel({ slot: "starter", status })).toBe("None");
		}
	});

	test("names the tool that is linked", () => {
		expect(
			toolLabel({
				entryId: ENTRY_ID,
				entryName: "Vector",
				slot: "starter",
				status: "active",
			})
		).toBe("Vector");
	});

	test("lets one pick a tool only where a place shows one", () => {
		expect(takesTool({ slot: "starter", status: "active" })).toBe(true);
		expect(takesTool({ slot: "spotlight", status: "pending" })).toBe(true);
		expect(takesTool({ slot: "platinum", status: "active" })).toBe(false);
		expect(takesTool({ slot: "starter", status: "expired" })).toBe(false);
	});

	test("is in the list", () => {
		expect(SPONSORSHIP_COLUMNS.map((column) => column.header)).toContain(
			"Tool"
		);
	});
});
