import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { type ConfirmState, ConfirmView } from "./confirm-view";
import { WAY_BACK_AFTER_NO } from "./leave-messages";

const HEADING_RE = /<h1[\s>]/g;
const QUOTE_RE = /"/g;
const EVERY_STEP: readonly ConfirmState[] = [
	{ step: "no-link" },
	{ step: "waiting" },
	{ step: "confirming" },
	{ step: "done", email: "r***@example.com" },
	{ step: "invalid" },
	{ step: "expired" },
	{ step: "unavailable" },
	{ step: "error" },
];
/** The steps that offer the signup field: the link of the page no longer works. */
const WITH_FIELD = new Set<ConfirmState["step"]>(["invalid", "expired"]);
const AFTER_A_NO =
	'Did you press "Never send to this address" before? The signup form will not bring this address back, because anybody can fill it in. Go back to that page from the email (the link under the confirm button). It has a link to your email settings, where you can turn the weekly digest on. An Update Night account that has this address verified can turn the digest on too.';

function noop() {
	// The view is only rendered here, nothing is pressed.
}

function page(state: ConfirmState): string {
	return renderToStaticMarkup(<ConfirmView onConfirm={noop} state={state} />);
}

/** A text as the markup holds it. */
function inMarkup(text: string): string {
	return text.replace(QUOTE_RE, "&quot;");
}

describe("the confirm page of a link that no longer works", () => {
	test("a link that is not valid says what to do after a no, under the signup field", () => {
		const markup = page({ step: "invalid" });
		expect(markup).toContain("This confirmation link is not valid");
		expect(markup).toContain('type="email"');
		expect(markup).toContain(inMarkup(AFTER_A_NO));
		expect(markup.indexOf('type="email"')).toBeLessThan(
			markup.indexOf("Did you press")
		);
	});

	test("an expired link says it too: the no of an address outlives its links", () => {
		const markup = page({ step: "expired" });
		expect(markup).toContain("This confirmation link has expired");
		expect(markup).toContain('type="email"');
		expect(markup).toContain(inMarkup(AFTER_A_NO));
	});

	test("the line is the one text the unsubscribe page's words are kept with", () => {
		expect(WAY_BACK_AFTER_NO).toBe(AFTER_A_NO);
	});

	test("no other step shows the field or the line", () => {
		for (const state of EVERY_STEP) {
			const markup = page(state);
			const withField = WITH_FIELD.has(state.step);
			expect(markup.includes('type="email"')).toBe(withField);
			expect(markup.includes("Did you press")).toBe(withField);
		}
	});
});

describe("the other steps of the confirm page", () => {
	test("every step has one page heading", () => {
		for (const state of EVERY_STEP) {
			expect(page(state).match(HEADING_RE)).toHaveLength(1);
		}
	});

	test("a page without a link is not called broken", () => {
		const markup = page({ step: "no-link" });
		expect(markup).toContain("Open this page from your email");
		expect(markup).toContain('href="/newsletter"');
	});

	test("a confirmed reader sees the masked address", () => {
		expect(page({ step: "done", email: "r***@example.com" })).toContain(
			"The weekly digest goes to r***@example.com every Saturday."
		);
		expect(page({ step: "done", email: "" })).toContain(
			"The weekly digest goes to your address every Saturday."
		);
	});

	test("the steps that can be tried again have a button", () => {
		expect(page({ step: "waiting" })).toContain(">Confirm</button>");
		expect(page({ step: "unavailable" })).toContain(">Try again</button>");
		expect(page({ step: "error" })).toContain(">Try again</button>");
	});
});
