import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import Footer from "./footer";
import { PRIMARY_ACTION } from "./gallery/gallery-classes";

const REQUEST_BUTTON = /<button[^>]*>Request a tool<\/button>/;
const LOGO = /<img[^>]*src="\/logo.svg"[^>]*>/;
const LEGAL_NAV = /<nav aria-label="Legal"[^>]*>.*?<\/nav>/;

describe("footer", () => {
	test("the logo has its size in the page, so nothing moves when it loads", () => {
		const logo = renderToStaticMarkup(<Footer />).match(LOGO)?.[0];
		expect(logo).toContain('height="20"');
		expect(logo).toContain('width="20"');
	});

	test("the request a tool button is the solid primary pill", () => {
		const html = renderToStaticMarkup(<Footer />);
		const button = html.match(REQUEST_BUTTON)?.[0];
		expect(button).toBeDefined();
		expect(button).toContain(`class="${PRIMARY_ACTION} cursor-pointer"`);
		expect(button).not.toContain("bg-background");
	});

	test("the bottom row links the terms and the privacy policy", () => {
		const html = renderToStaticMarkup(<Footer />);
		const legal = html.match(LEGAL_NAV)?.[0];
		expect(legal).toBeDefined();
		expect(legal).toContain('href="/terms"');
		expect(legal).toContain(">Terms</a>");
		expect(legal).toContain('href="/privacy"');
		expect(legal).toContain(">Privacy</a>");
	});
	test("renders as a plain full-width section without a card box", () => {
		const html = renderToStaticMarkup(<Footer />);
		expect(html).not.toContain("rounded-3xl bg-frame");
		expect(html).toContain("border-t");
	});
});
