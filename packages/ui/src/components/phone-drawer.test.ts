import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DRAWER_BODY, DRAWER_CARD } from "./phone-drawer";

const CSS = readFileSync(
	join(import.meta.dir, "../styles/phone-drawer.css"),
	"utf8"
);

describe("phone drawer", () => {
	test("the card rests at half the screen, and at all of it once pulled up", () => {
		expect(CSS).toContain("--drawer-rest: var(--drawer-half);");
		expect(CSS).toContain("--drawer-rest: 100%;");
		expect(DRAWER_CARD.split(" ")).toContain("overflow-hidden");
	});

	test("its content scrolls inside it", () => {
		expect(DRAWER_BODY.split(" ")).toContain("overflow-y-auto");
		expect(DRAWER_BODY.split(" ")).toContain("overscroll-contain");
		expect(DRAWER_BODY.split(" ")).toContain("min-h-0");
	});
});
