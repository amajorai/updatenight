import { describe, expect, test } from "bun:test";
import { DRAWER_BODY } from "./credenza";

describe("credenza drawer body", () => {
	test("its one column is the drawer's width, not its widest child's", () => {
		expect(DRAWER_BODY.split(" ")).toContain("grid");
		expect(DRAWER_BODY.split(" ")).toContain("grid-cols-[minmax(0,1fr)]");
	});

	test("it scrolls inside the drawer", () => {
		expect(DRAWER_BODY.split(" ")).toContain("overflow-y-auto");
		expect(DRAWER_BODY.split(" ")).toContain("min-h-0");
	});
});
