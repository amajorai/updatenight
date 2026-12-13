import { describe, expect, test } from "bun:test";
import {
	AuthFormFrameContext,
	AuthFormLayout,
} from "@updatenight/ui/components/auth-form-layout";
import { renderToStaticMarkup } from "react-dom/server";
import {
	AUTH_DIALOG_FORM_FRAME,
	AuthDialogContext,
	AuthLink,
} from "./auth-dialog";
import { BarePageHeader } from "./bare-page-header";

describe("AuthLink", () => {
	test("on the full page it is a plain link, so the next form loads as a full page", () => {
		const html = renderToStaticMarkup(
			<AuthLink className="link" href="/signup?redirect=%2Fevents">
				Sign up
			</AuthLink>
		);

		expect(html).toBe(
			'<a class="link" href="/signup?redirect=%2Fevents">Sign up</a>'
		);
	});

	test("in the dialog it is a router link to the same address", () => {
		const html = renderToStaticMarkup(
			<AuthDialogContext.Provider value={true}>
				<AuthLink className="link" href="/forgot-password">
					Forgot password?
				</AuthLink>
			</AuthDialogContext.Provider>
		);

		expect(html).toContain('href="/forgot-password"');
		expect(html).toContain("Forgot password?");
	});
});

describe("BarePageHeader", () => {
	test("the full page shows the logo as the way home", () => {
		const html = renderToStaticMarkup(<BarePageHeader title="Welcome back" />);
		expect(html).toContain('aria-label="Update Night home"');
		expect(html).toContain("Welcome back");
	});

	test("the dialog shows the title alone, the page is still under it", () => {
		const html = renderToStaticMarkup(
			<AuthDialogContext.Provider value={true}>
				<BarePageHeader title="Welcome back" />
			</AuthDialogContext.Provider>
		);
		expect(html).not.toContain("Update Night home");
		expect(html).toContain("Welcome back");
		// The dialog's title is in the interface face, not the display serif.
		expect(html).toContain("<h2");
		expect(html).not.toContain("font-display");
	});
});

describe("auth form in the dialog", () => {
	test("the title block is the dialog's header, the form follows it", () => {
		const html = renderToStaticMarkup(
			<AuthDialogContext.Provider value={true}>
				<AuthFormFrameContext.Provider value={AUTH_DIALOG_FORM_FRAME}>
					<AuthFormLayout
						header={<BarePageHeader title="Welcome back" />}
						onSubmit={() => undefined}
						pending={false}
						renderSwitchLink={(props) => <a href="/signup" {...props} />}
						switchLabel="Sign up"
						switchPrompt="New here?"
					>
						<input placeholder="Email" />
					</AuthFormLayout>
				</AuthFormFrameContext.Provider>
			</AuthDialogContext.Provider>
		);
		// Credenza pins its header on phones, so the title stays in view while
		// the form scrolls inside the half-height drawer.
		const header = html.indexOf('data-slot="dialog-header"');
		expect(header).toBeGreaterThan(-1);
		expect(html.indexOf("Welcome back")).toBeGreaterThan(header);
		expect(html.indexOf("<form")).toBeGreaterThan(html.indexOf("Welcome back"));
		// Not the full page's frame, which fills the window's height.
		expect(html).not.toContain("min-h-full");
	});

	test("the full page keeps its own frame and a plain title block", () => {
		const html = renderToStaticMarkup(
			<AuthFormLayout
				header={<BarePageHeader title="Welcome back" />}
				onSubmit={() => undefined}
				pending={false}
				renderSwitchLink={(props) => <a href="/signup" {...props} />}
				switchLabel="Sign up"
				switchPrompt="New here?"
			>
				<input placeholder="Email" />
			</AuthFormLayout>
		);
		expect(html).not.toContain('data-slot="dialog-header"');
		expect(html).toContain("min-h-full");
	});
});
