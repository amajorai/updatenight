import { describe, expect, mock, test } from "bun:test";
import {
	AUTH_DIALOG_LABELS,
	AUTH_DIALOG_PAGES,
	authDialogPage,
	authPageAt,
	closeAuthDialogOnOpenChange,
} from "./auth-dialog-route";

const SENTENCE_CASE = /^[A-Z][^A-Z]*$/;

describe("authPageAt", () => {
	test("is the auth page of an address, and nothing for other pages", () => {
		expect(authPageAt("/login")).toBe("login");
		expect(authPageAt("/forgot-password")).toBe("forgot-password");
		expect(authPageAt("/tools/login")).toBeNull();
		expect(authPageAt("/")).toBeNull();
		expect(authPageAt(null)).toBeNull();
	});
});

describe("authDialogPage", () => {
	test("finds the auth page the @modal slot intercepted", () => {
		expect(authDialogPage(["(.)login"])).toBe("login");
		expect(authDialogPage(["(auth-dialog)", "(.)signup"])).toBe("signup");
		expect(authDialogPage(["(.)forgot-password"])).toBe("forgot-password");
		expect(authDialogPage(["(.)reset-password"])).toBe("reset-password");
	});

	test("a direct visit fills the slot with its catch-all: no dialog", () => {
		expect(authDialogPage(["login"])).toBeNull();
		expect(authDialogPage(["signup"])).toBeNull();
	});

	test("other dialogs and an empty slot are not auth dialogs", () => {
		expect(authDialogPage(["(.)tools", "cursor"])).toBeNull();
		expect(authDialogPage(["(.)loginx"])).toBeNull();
		expect(authDialogPage([])).toBeNull();
		expect(authDialogPage(null)).toBeNull();
		expect(authDialogPage(undefined)).toBeNull();
	});

	test("every auth page has a dialog name", () => {
		for (const page of AUTH_DIALOG_PAGES) {
			expect(AUTH_DIALOG_LABELS[page].length).toBeGreaterThan(0);
		}
	});

	test("the names are in sentence case, as the forms show them as their titles", () => {
		expect(
			Object.values(AUTH_DIALOG_LABELS).filter(
				(label) => !SENTENCE_CASE.test(label)
			)
		).toEqual([]);
	});
});

describe("closeAuthDialogOnOpenChange", () => {
	test("closing goes back to the page under the dialog, once", () => {
		const back = mock(() => undefined);
		const onOpenChange = closeAuthDialogOnOpenChange(back);
		onOpenChange(true);
		expect(back).not.toHaveBeenCalled();
		onOpenChange(false);
		expect(back).toHaveBeenCalledTimes(1);
	});
});
