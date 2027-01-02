import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AUTH_DIALOG_PAGES } from "@/src/lib/auth-dialog-route";

// Every page in app/(auth) also opens as a dialog when a link in the app
// leads to it: app/@modal/(auth-dialog)/(.)<page> shows the same form, and
// the group's layout puts it in AuthDialog.

const AUTH = join(import.meta.dir, "..", "(auth)");
const DIALOGS = join(import.meta.dir, "(auth-dialog)");
const FORM_IMPORT = /^import \w+ from "(@\/src\/components\/[\w-]+-form)";$/m;

const authPages = readdirSync(AUTH, { withFileTypes: true })
	.filter(
		(entry) =>
			entry.isDirectory() && existsSync(join(AUTH, entry.name, "page.tsx"))
	)
	.map((entry) => entry.name);

const read = (path: string) => readFileSync(path, "utf8");

describe("auth pages as dialogs", () => {
	test("finds the auth pages, and each is known as a dialog", () => {
		expect(authPages.toSorted()).toEqual([
			"forgot-password",
			"login",
			"reset-password",
			"signup",
		]);
		expect([...AUTH_DIALOG_PAGES].toSorted()).toEqual(authPages.toSorted());
	});

	test("one layout puts every auth form in the dialog", () => {
		const layout = read(join(DIALOGS, "layout.tsx"));
		expect(layout).toContain("<AuthDialog ");
		// The forms that link to each other change inside the dialog.
		for (const form of ["SignInForm", "SignUpForm", "ForgotPasswordForm"]) {
			expect(layout).toContain(`<${form} />`);
		}
	});

	for (const name of authPages) {
		test(`/${name} has an intercepting route with the same form`, () => {
			const page = read(join(AUTH, name, "page.tsx"));
			const dialogFile = join(DIALOGS, `(.)${name}`, "page.tsx");
			expect(existsSync(dialogFile)).toBe(true);
			const dialog = read(dialogFile);
			const form = page.match(FORM_IMPORT)?.[1];

			expect(form).toBeString();
			expect(dialog.match(FORM_IMPORT)?.[1]).toBe(form as string);
			// A signed-in visitor is sent on from the dialog as from the page.
			expect(dialog.includes("redirectIfSignedIn(")).toBe(
				page.includes("redirectIfSignedIn(")
			);
		});
	}
});
