import { describe, expect, test } from "bun:test";

import { debugErrorPageOn } from "./switch";

describe("/debug/error switch", () => {
	test("is off unless UN_DEBUG_ERROR_PAGE is exactly 1", () => {
		expect(debugErrorPageOn({})).toBe(false);
		expect(debugErrorPageOn({ UN_DEBUG_ERROR_PAGE: "0" })).toBe(false);
		expect(debugErrorPageOn({ UN_DEBUG_ERROR_PAGE: "true" })).toBe(false);
		expect(debugErrorPageOn({ UN_DEBUG_ERROR_PAGE: "1" })).toBe(true);
	});
});
