import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ErrorId } from "./error-id";

describe("ErrorId", () => {
	test("shows the id and a Copy button", () => {
		const html = renderToStaticMarkup(<ErrorId id="k3v9x2m7q1ab" />);
		expect(html).toContain("Error id");
		expect(html).toContain("k3v9x2m7q1ab");
		expect(html).toContain('aria-label="Copy error id"');
		expect(html).toContain(">Copy</button>");
	});

	test("shows nothing before there is an id", () => {
		expect(renderToStaticMarkup(<ErrorId id={null} />)).toBe("");
	});
});
