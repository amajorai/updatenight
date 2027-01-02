import { describe, expect, test } from "bun:test";
import { pathHere } from "./use-account-first";

const NEWS = { pathname: "/news", search: "?page=2" };

describe("the page somebody is on", () => {
	test("keeps its filters", () => {
		expect(pathHere(NEWS)).toBe("/news?page=2");
	});

	test("takes the place on the page from the caller", () => {
		expect(pathHere(NEWS, "/news#replies")).toBe("/news?page=2#replies");
	});

	test("is not the page a list entry leads to", () => {
		expect(pathHere(NEWS, "/posts/abc#replies")).toBe("/news?page=2");
	});
});
