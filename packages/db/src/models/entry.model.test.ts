import { describe, expect, it } from "bun:test";
import { Entry } from "./entry.model.ts";

describe("Entry component preview defaults", () => {
	it("leaves a missing preview undefined instead of creating an empty subdocument", () => {
		const entry = new Entry({
			kind: "component",
			slug: "empty-state",
			name: "Empty State",
			homepageUrl: "https://example.com/components/empty-state",
		});

		expect(entry.componentPreview).toBeUndefined();
	});
});
