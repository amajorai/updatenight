import { describe, expect, it } from "bun:test";
import {
	escapeCatalogText,
	getCatalogEntryUrl,
	getEntryPageUrl,
	normalizeCatalogUrl,
} from "./catalog";
import { WEB_BASE } from "./site";

describe("extension catalog links", () => {
	it("normalizes tracking queries and fragments while preserving non-default ports", () => {
		expect(
			normalizeCatalogUrl("https://Example.com:8443/tools/pixel/?ref=mail#install")
		).toBe("https://example.com:8443/tools/pixel");
	});

	it("opens the plural web route for each catalog kind", () => {
		expect(getCatalogEntryUrl("tool", "pixel-editor")).toBe(
			`${WEB_BASE}/tools/pixel-editor`
		);
		expect(getCatalogEntryUrl("skill", "code-helper")).toBe(
			`${WEB_BASE}/skills/code-helper`
		);
		expect(getCatalogEntryUrl("mcp", "github-server")).toBe(
			`${WEB_BASE}/mcp/github-server`
		);
		expect(getCatalogEntryUrl("component-library", "quiet-ui")).toBe(
			`${WEB_BASE}/libraries/quiet-ui`
		);
		expect(getCatalogEntryUrl("other", "slug")).toBeNull();
	});

	it("opens a single component under its library", () => {
		const component = {
			kind: "component",
			slug: "quiet-ui-date-picker",
			componentLibrarySlug: "quiet-ui",
			componentSlug: "date-picker",
		};
		expect(getEntryPageUrl(component)).toBe(`${WEB_BASE}/libraries/quiet-ui/date-picker`);
		expect(getEntryPageUrl({ ...component, componentSlug: null })).toBeNull();
		expect(getEntryPageUrl({ kind: "tool", slug: "pixel-editor" })).toBe(`${WEB_BASE}/tools/pixel-editor`);
	});

	it("encodes a slug as one route segment", () => {
		expect(getCatalogEntryUrl("tool", "one/two ?" )).toBe(
			`${WEB_BASE}/tools/one%2Ftwo%20%3F`
		);
	});

	it("escapes API text before inserting it into extension markup", () => {
		expect(escapeCatalogText(`<img src='x' onerror="run()">`)).toBe(
			"&lt;img src=&#39;x&#39; onerror=&quot;run()&quot;&gt;"
		);
	});
});
