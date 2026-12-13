import type { Notifier } from "./notifier";

interface AuthError {
	code?: string;
	message?: string;
	statusText: string;
}

interface AuthErrorContext {
	error: AuthError;
}

/**
 * Better Auth fetch callbacks for email sign in and sign up: toast, run the
 * app's cleanup, then load the return path.
 */
export function emailAuthCallbacks({
	beforeRedirect,
	describeError,
	notify,
	replace = false,
	returnPath,
	successMessage,
}: {
	/** Runs after the success toast and before the page changes. */
	beforeRedirect?: () => Promise<unknown>;
	/** The app's own words for a failed request; without it the server's message is shown. */
	describeError?: (error: AuthError) => string;
	notify: Notifier;
	/**
	 * Load the return path in place of the current history entry, so Back
	 * does not lead to the form again (the sign in dialog).
	 */
	replace?: boolean;
	returnPath: string;
	successMessage: string;
}) {
	return {
		onError: ({ error }: AuthErrorContext) => {
			notify.error(
				describeError?.(error) ?? (error.message || error.statusText)
			);
		},
		onSuccess: async () => {
			notify.success(successMessage);
			await beforeRedirect?.();
			if (replace) {
				window.location.replace(returnPath);
			} else {
				window.location.href = returnPath;
			}
		},
	};
}
