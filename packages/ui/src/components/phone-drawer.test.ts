import { describe, expect, test } from "bun:test";
import { DRAWER_BODY, DRAWER_POPUP } from "./phone-drawer";

describe("phone drawer", () => {
	test("the card is at most half the screen", () => {
		expect(DRAWER_POPUP.split(" ")).toContain("max-h-[min(100%,50dvh)]");
		expect(DRAWER_POPUP.split(" ")).toContain("overflow-hidden");
	});

	test("its content scrolls inside it", () => {
		expect(DRAWER_BODY.split(" ")).toContain("overflow-y-auto");
		expect(DRAWER_BODY.split(" ")).toContain("overscroll-contain");
		expect(DRAWER_BODY.split(" ")).toContain("min-h-0");
	});
});
