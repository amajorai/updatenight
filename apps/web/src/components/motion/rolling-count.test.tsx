import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RollingCount } from "./rolling-count";

const TAG_RE = /<[^>]+>/g;

function shown(value: number): string {
	return renderToStaticMarkup(<RollingCount value={value} />).replace(
		TAG_RE,
		""
	);
}

describe("a rolling count", () => {
	test("shows nothing at 0, the number from 1, and the short form from 1,000", () => {
		expect(shown(0)).toBe("");
		expect(shown(1)).toBe("1");
		expect(shown(999)).toBe("999");
		expect(shown(1234)).toBe("1.2K");
	});
});
