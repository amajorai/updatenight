import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { FactList } from "./fact-list";

/** The classes that keep a value on one line or cut it. */
const CUT_OFF = /truncate|line-clamp|whitespace-nowrap/;

describe("the fact sheet of an entry", () => {
	it("wraps a long value and never cuts it off", () => {
		const maker = "Agentic AI Foundation (Linux Foundation)";
		const html = renderToStaticMarkup(
			<FactList
				facts={[
					["Publisher", maker],
					["Pricing", "Open source"],
				]}
			/>
		);
		expect(html).toContain(maker);
		expect(html).toContain("break-words");
		expect(html).not.toMatch(CUT_OFF);
	});
});
