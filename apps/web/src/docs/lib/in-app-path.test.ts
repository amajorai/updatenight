import { expect, test } from "bun:test";

import { inAppPath } from "./in-app-path";

const APP = "https://app.updatenight.com";

test("an address on the app becomes a path on the same site", () => {
	expect(inAppPath(APP, APP)).toBe("/");
	expect(inAppPath(`${APP}/device`, APP)).toBe("/device");
	expect(inAppPath(`${APP}/news?tab=top`, APP)).toBe("/news?tab=top");
	expect(inAppPath(`${APP}#top`, APP)).toBe("#top");
});

test("other sites, and look-alike hosts, stay as they are", () => {
	expect(inAppPath("https://api.updatenight.com/api/auth", APP)).toBe(
		"https://api.updatenight.com/api/auth"
	);
	expect(inAppPath(`${APP}.evil.test/x`, APP)).toBe(`${APP}.evil.test/x`);
	expect(inAppPath("/docs/cli", APP)).toBe("/docs/cli");
});
