import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import Footer from "./footer";
import { PRIMARY_ACTION } from "./gallery/gallery-classes";

const SUBMIT_BUTTON = /<button[^>]*>Submit a tool<\/button>/;

describe("footer", () => {
	test("the submit a tool button is the solid primary pill", () => {
		const html = renderToStaticMarkup(<Footer />);
		const button = html.match(SUBMIT_BUTTON)?.[0];
		expect(button).toBeDefined();
		expect(button).toContain(`class="${PRIMARY_ACTION} cursor-pointer"`);
		expect(button).not.toContain("bg-background");
	});
});
