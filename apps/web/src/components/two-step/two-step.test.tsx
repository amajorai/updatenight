import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RecoveryCodes } from "./recovery-codes";
import { TwoStepConfirmForm } from "./two-step-confirm-form";
import { TwoStepNotice } from "./two-step-notice";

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

	test("the notice leads staff to the set-up and back to the admin pages", () => {
		const markup = renderToStaticMarkup(<TwoStepNotice enforceAt={null} />);
		expect(markup).toContain('href="/account/two-step?next=%2Fadmin"');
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
