/**
 * The sign in, sign up and password pages also open as a dialog over the
 * page a visitor is on, when a link in the app leads there
 * (app/@modal/(auth-dialog)/(.)<page>). A direct visit or a reload shows the
 * full page.
 */
export const AUTH_DIALOG_PAGES = [
	"login",
	"signup",
	"forgot-password",
	"reset-password",
] as const;

export type AuthDialogPage = (typeof AUTH_DIALOG_PAGES)[number];

/** The dialog's name, read out by screen readers. */
export const AUTH_DIALOG_LABELS: Record<AuthDialogPage, string> = {
	"forgot-password": "Forgot password",
	login: "Sign in",
	"reset-password": "Choose a password",
	signup: "Create account",
};

const INTERCEPTED = "(.)";

/**
 * Which auth page is open as a dialog, from the selected segments of the
 * @modal slot: `(.)login` while the login dialog is open. A direct visit
 * fills the slot with its catch-all instead (the plain `login`), which is no
 * dialog.
 */
export function authDialogPage(
	segments: readonly string[] | null | undefined
): AuthDialogPage | null {
	for (const segment of segments ?? []) {
		if (!segment.startsWith(INTERCEPTED)) {
			continue;
		}
		const page = segment.slice(INTERCEPTED.length);
		const found = AUTH_DIALOG_PAGES.find((name) => name === page);
		if (found) {
			return found;
		}
	}
	return null;
}

/**
 * The auth page an address shows, which is the form in the open dialog: a
 * switch between the forms changes the address and not the route.
 */
export function authPageAt(
	pathname: string | null | undefined
): AuthDialogPage | null {
	return AUTH_DIALOG_PAGES.find((name) => pathname === `/${name}`) ?? null;
}

/** Closes the dialog by going back to the page under it. */
export function closeAuthDialogOnOpenChange(back: () => void) {
	return (open: boolean) => {
		if (!open) {
			back();
		}
	};
}
