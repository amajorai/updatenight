import { describe, expect, test } from "bun:test";

import { BUILD_ID, isThisBuild, versioned } from "./build-id";

describe("versioned", () => {
	test("puts the build in the URL", () => {
		expect(versioned("/icons/favicon-196.png", "abc123")).toBe(
			"/icons/favicon-196.png?v=abc123"
		);
	});

	test("keeps a query and a fragment the URL already has", () => {
		expect(versioned("/assets/a.glb?lod=1", "b")).toBe(
			"/assets/a.glb?lod=1&v=b"
		);
		expect(versioned("/assets/a.svg#star", "b")).toBe("/assets/a.svg?v=b#star");
	});

	test("uses this build's id by default", () => {
		expect(versioned("/x.png")).toBe(`/x.png?v=${BUILD_ID}`);
		expect(BUILD_ID.length).toBeGreaterThan(0);
	});
});

describe("isThisBuild", () => {
	test("knows this build and no other", () => {
		expect(isThisBuild(BUILD_ID)).toBe(true);
		expect(isThisBuild(`${BUILD_ID}x`)).toBe(false);
		expect(isThisBuild("")).toBe(false);
		expect(isThisBuild(undefined)).toBe(false);
	});
});
