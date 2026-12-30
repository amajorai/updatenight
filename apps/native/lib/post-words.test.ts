import { describe, expect, it } from "bun:test";
import { postWords } from "./post-words";

describe("postWords", () => {
	it("drops the marks of bold, slanted and struck words", () => {
		expect(postWords("**Big** _news_ ~~today~~ *now*")).toBe(
			"Big news today now",
		);
		expect(postWords("**_Both_** and ***inside***")).toBe("Both and inside");
	});

	it("drops the backslashes the editor saves", () => {
		expect(postWords("5 \\* 3, \\_name\\_ and a\\\\*b")).toBe(
			"5 * 3, _name_ and a\\*b",
		);
	});

	it("keeps signs that are not marks", () => {
		expect(postWords("5 * 3 and 2*3, snake_case_name")).toBe(
			"5 * 3 and 2*3, snake_case_name",
		);
		expect(postWords("- one\n- two\n> said")).toBe("- one\n- two\n> said");
	});

	it("shows a link with its address, and leaves an address alone", () => {
		expect(postWords("[the docs](https://example.com/a_b_c)")).toBe(
			"the docs (https://example.com/a_b_c)",
		);
		expect(postWords("https://example.com/_a_/*b*")).toBe(
			"https://example.com/_a_/*b*",
		);
	});

	it("shows a saved mention as the name", () => {
		expect(postWords("**Thanks [@Ada \\] L](user://ada)**")).toBe(
			"Thanks @Ada ] L",
		);
	});
});
