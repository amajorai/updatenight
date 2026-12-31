import { describe, expect, it } from "bun:test";

import { docsPageTitle } from "./page-title";

describe("docsPageTitle", () => {
	it("does not name the docs twice on the docs home", () => {
		expect(docsPageTitle("Update Night Docs")).toEqual({
			absolute: "Update Night Docs",
		});
	});

	it("leaves the other pages to the title pattern of the layout", () => {
		expect(docsPageTitle("Self-Hosting")).toBe("Self-Hosting");
	});
});
