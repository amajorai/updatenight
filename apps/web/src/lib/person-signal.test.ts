import { describe, expect, test } from "bun:test";
import { personWatch } from "./person-signal";

/** A window whose events all count as the person's, as in a real browser. */
function page(counts?: (event: Event) => boolean) {
	const target = new EventTarget();
	const ran: string[] = [];
	const when = personWatch(() => target, counts ?? (() => true));
	return {
		fire: (type: string) => target.dispatchEvent(new Event(type)),
		ran,
		when: (name: string) => when(() => ran.push(name)),
	};
}

describe("a person at the page", () => {
	test("is seen at the first move, tap, key or wheel", () => {
		for (const sign of [
			"click",
			"keydown",
			"pointerdown",
			"pointermove",
			"touchstart",
			"wheel",
		]) {
			const { fire, ran, when } = page();
			when("counted");
			expect(ran).toEqual([]);
			fire(sign);
			expect(ran).toEqual(["counted"]);
		}
	});

	test("is not seen when the page only loads and scrolls", () => {
		const { fire, ran, when } = page();
		when("counted");
		for (const type of ["load", "scroll", "focus", "visibilitychange"]) {
			fire(type);
		}
		expect(ran).toEqual([]);
	});

	test("is not seen in an event a script made", () => {
		const target = new EventTarget();
		const ran: string[] = [];
		personWatch(() => target)(() => ran.push("counted"));
		// An event from dispatchEvent is never trusted.
		target.dispatchEvent(new Event("pointermove"));
		expect(ran).toEqual([]);
	});

	test("is there for everything that waited, each once", () => {
		const { fire, ran, when } = page();
		when("script");
		when("view");
		fire("pointermove");
		fire("keydown");
		expect(ran).toEqual(["script", "view"]);
	});

	test("stays there: a page opened later is counted at once", () => {
		const { fire, ran, when } = page();
		when("first page");
		fire("wheel");
		when("second page");
		expect(ran).toEqual(["first page", "second page"]);
	});

	test("does not count a page that was left before", () => {
		const { fire, ran, when } = page();
		const left = when("left");
		when("open");
		left();
		fire("touchstart");
		expect(ran).toEqual(["open"]);
	});
});
