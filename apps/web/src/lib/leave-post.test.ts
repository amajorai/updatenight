import { describe, expect, test } from "bun:test";
import { backLeavesPost } from "./leave-post";

const POST = "/posts/64b000000000000000000001";

function steps(paths: string[], index = paths.length - 1) {
	return {
		currentEntry: { index },
		entries: () => paths.map((path) => ({ url: `https://un.test${path}` })),
	};
}

describe("where a deleted post's page goes", () => {
	test("back to the feed or the profile it was opened from", () => {
		expect(backLeavesPost(steps(["/", POST]), POST)).toBe(true);
		expect(backLeavesPost(steps(["/people/ada", POST]), POST)).toBe(true);
	});

	test("not back to the post itself, its other sort or its stats", () => {
		expect(backLeavesPost(steps([POST, `${POST}?sort=newest`]), POST)).toBe(
			false
		);
		expect(backLeavesPost(steps([`${POST}/stats`, POST]), POST)).toBe(false);
	});

	test("not back when the post was opened straight away", () => {
		expect(backLeavesPost(steps([POST]), POST)).toBe(false);
		// A step the browser holds for Forward does not count.
		expect(backLeavesPost(steps([POST, "/"], 0), POST)).toBe(false);
		expect(backLeavesPost(undefined, POST)).toBe(false);
	});
});
