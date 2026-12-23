import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RecoveryCodes } from "./recovery-codes";
import { TwoStepConfirmForm } from "./two-step-confirm-form";
import { twoStepHref } from "./two-step-paths";
import { twoStepSubtitle } from "./two-step-words";

const answered = () => Promise.resolve();

describe("two-step sign-in", () => {
	test("asks for the app code and offers the recovery code", () => {
		const markup = renderToStaticMarkup(
			<TwoStepConfirmForm methods={["app", "recovery"]} onAnswer={answered} />
		);
		expect(markup).toContain("Code from your authenticator app");
		expect(markup).toContain("Use a recovery code");
		expect(markup).not.toContain("Use a passkey");
	});

	test("asks for the passkey when that is the only method", () => {
		const markup = renderToStaticMarkup(
			<TwoStepConfirmForm methods={["passkey"]} onAnswer={answered} />
		);
		expect(markup).toContain("Use your passkey");
		expect(markup).not.toContain("authenticator app");
	});

	test("the set-up leads back to the page that asked for it", () => {
		expect(twoStepHref("/admin/deals?page=2")).toBe(
			"/account/two-step?next=%2Fadmin%2Fdeals%3Fpage%3D2"
		);
		expect(twoStepHref()).toBe("/account/two-step");
	});

	test("says what an admin has to do, and never by when", () => {
		expect(twoStepSubtitle("setup")).toContain("Set up an authenticator app");
		expect(twoStepSubtitle("confirm")).toContain("Confirm it is you");
		expect(twoStepSubtitle("ok")).toBe(twoStepSubtitle());
	});

	test("shows every new recovery code", () => {
		const codes = ["aaaaa-11111", "bbbbb-22222"];
		const markup = renderToStaticMarkup(
			<RecoveryCodes codes={codes} onSaved={() => undefined} />
		);
		for (const code of codes) {
			expect(markup).toContain(code);
		}
	});
});
