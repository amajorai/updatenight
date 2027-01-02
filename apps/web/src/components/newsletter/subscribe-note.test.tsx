import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { type FieldState, SubscribeNote } from "./subscribe-note";

const EMAIL = "member@example.com";
const TERMS = "By joining, you agree to our";
const UNVERIFIED = "Your email isn&#x27;t verified.";
const PARAGRAPH = /<p[\s>]/g;

function note({
	hint,
	state = { step: "idle" },
	value = "",
	verified,
}: {
	hint?: string;
	state?: FieldState;
	value?: string;
	/** Left out for a visitor. */
	verified?: boolean;
}): string {
	return renderToStaticMarkup(
		<SubscribeNote
			account={verified === undefined ? null : { email: EMAIL, verified }}
			hint={hint}
			inputId="field"
			state={state}
			value={value}
		/>
	);
}

describe("the note under the digest field", () => {
	test("a visitor reads the terms", () => {
		const html = note({});
		expect(html).toContain(TERMS);
		expect(html).not.toContain(UNVERIFIED);
	});

	test("a verified member reads the terms", () => {
		const html = note({ value: EMAIL, verified: true });
		expect(html).toContain(TERMS);
		expect(html).not.toContain(UNVERIFIED);
	});

	test("an unverified address of the account takes the place of the terms", () => {
		const html = note({ value: EMAIL, verified: false });
		expect(html).toContain(UNVERIFIED);
		expect(html).toContain("Resend verification email");
		expect(html).not.toContain(TERMS);
	});

	test("another address does not need the account's, so the terms are back", () => {
		for (const value of ["", "other@example.com"]) {
			const html = note({ value, verified: false });
			expect(html).toContain(TERMS);
			expect(html).not.toContain(UNVERIFIED);
		}
	});

	test("an error and a goodbye stand alone", () => {
		const states: FieldState[] = [
			{ reason: "rate-limited", step: "failed" },
			{ step: "unread" },
			{ step: "left" },
		];
		for (const state of states) {
			for (const verified of [undefined, true, false]) {
				const html = note({ hint: "A hint.", state, value: EMAIL, verified });
				expect(html.match(PARAGRAPH)).toHaveLength(1);
				expect(html).not.toContain(TERMS);
				expect(html).not.toContain(UNVERIFIED);
			}
		}
	});

	test("the field can point at the error", () => {
		const html = note({ state: { reason: "invalid", step: "failed" } });
		expect(html).toContain('id="field-error"');
		expect(html).toContain('role="alert"');
	});

	test("the hint comes before the terms and fits the address", () => {
		const visitor = note({ hint: "We email a link." });
		expect(visitor.indexOf("We email a link.")).toBeLessThan(
			visitor.indexOf(TERMS)
		);
		const member = note({
			hint: "We email a link.",
			value: EMAIL,
			verified: true,
		});
		expect(member).toContain("One click signs you up.");
		expect(member).not.toContain("We email a link.");
	});
});
