import { describe, expect, test } from "bun:test";
import { readingPoint } from "./held-place";

interface Box {
	bottom: number;
	children?: Box[];
	display?: string;
	name: string;
	position?: string;
	top: number;
}

/** A stand-in for an element: its box on the screen and its style. */
function element(box: Box): Element {
	return {
		...box,
		children: (box.children ?? []).map(element),
		getBoundingClientRect: () => ({
			bottom: box.bottom,
			height: box.bottom - box.top,
			top: box.top,
		}),
	} as unknown as Element;
}

function reading(children: Box[]): string | undefined {
	const root = element({ bottom: 5000, children, name: "page", top: -5000 });
	const found = readingPoint(root, 0, 900, (child) => {
		const { display = "block", position = "static" } = child as unknown as Box;
		return { display, position };
	});
	return (found as unknown as Box | null)?.name;
}

describe("readingPoint", () => {
	test("is the first post that shows whole, not one above the view", () => {
		expect(
			reading([
				{ bottom: -300, name: "gone", top: -600 },
				{ bottom: 0, name: "just gone", top: -300 },
				{ bottom: 300, name: "read", top: 0 },
				{ bottom: 600, name: "next", top: 300 },
			])
		).toBe("read");
	});

	test("looks inside a list that starts above the view", () => {
		expect(
			reading([
				{
					bottom: 4000,
					children: [
						{ bottom: -10, name: "gone", top: -400 },
						{ bottom: 500, name: "read", top: 20 },
					],
					name: "list",
					top: -4000,
				},
			])
		).toBe("read");
	});

	test("is the long text itself when nothing in it shows whole", () => {
		expect(reading([{ bottom: 2000, name: "text", top: -500 }])).toBe("text");
	});

	test("is never a bar that sticks to the top or a box that is not drawn", () => {
		expect(
			reading([
				{ bottom: 50, name: "tabs", position: "sticky", top: 0 },
				{ bottom: 50, display: "none", name: "hidden", top: 0 },
				{ bottom: 0, name: "empty", top: 0 },
				{ bottom: 400, name: "read", top: 60 },
			])
		).toBe("read");
	});

	test("looks through a wrapper that has no box of its own", () => {
		expect(
			reading([
				{
					bottom: 0,
					children: [{ bottom: 400, name: "read", top: 60 }],
					display: "contents",
					name: "wrapper",
					top: 0,
				},
			])
		).toBe("read");
	});

	test("is nothing on an empty page", () => {
		expect(reading([])).toBeUndefined();
	});
});
