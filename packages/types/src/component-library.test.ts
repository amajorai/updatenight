import { describe, expect, it } from "bun:test";
import {
	buildComponentEntrySlug,
	getComponentPageHref,
	isComponentSlug,
	isSafeComponentMediaUrl,
} from "./component-library.ts";

describe("component-library helpers", () => {
	it("keeps the public component URL nested under its library", () => {
		expect(getComponentPageHref("shadcn-ui", "alert-dialog")).toBe(
			"/libraries/shadcn-ui/alert-dialog"
		);
	});

	it("keeps stored entry slugs unique across libraries", () => {
		expect(buildComponentEntrySlug("library-a", "button")).toBe(
			"library-a-button"
		);
		expect(buildComponentEntrySlug("library-b", "button")).not.toBe(
			buildComponentEntrySlug("library-a", "button")
		);
	});

	it("accepts only lowercase URL-safe component slugs", () => {
		expect(isComponentSlug("alert-dialog")).toBe(true);
		expect(isComponentSlug("../admin")).toBe(false);
		expect(isComponentSlug("Uppercase")).toBe(false);
	});

	it("accepts HTTPS media URLs and rejects active or insecure schemes", () => {
		expect(isSafeComponentMediaUrl("https://cdn.example.com/preview.png")).toBe(
			true
		);
		expect(isSafeComponentMediaUrl("http://cdn.example.com/preview.png")).toBe(
			false
		);
		expect(isSafeComponentMediaUrl("javascript:alert(1)")).toBe(false);
		expect(isSafeComponentMediaUrl("not a URL")).toBe(false);
	});
});
