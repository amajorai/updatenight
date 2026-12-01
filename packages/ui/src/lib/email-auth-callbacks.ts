import type { Notifier } from "./notifier";

interface AuthErrorContext {
	error: { message?: string; statusText: string };
}

/**
 * Better Auth fetch callbacks for email sign in and sign up: toast, run the
 * app's cleanup, then load the return path.
 */
export function emailAuthCallbacks({
	beforeRedirect,
	notify,
	returnPath,
	successMessage,
}: {
	/** Runs after the success toast and before the page changes. */
	beforeRedirect?: () => Promise<unknown>;
	notify: Notifier;
	returnPath: string;
	successMessage: string;
}) {
	return {
		onError: ({ error }: AuthErrorContext) => {
			notify.error(error.message || error.statusText);
		},
		onSuccess: async () => {
			notify.success(successMessage);
			await beforeRedirect?.();
			window.location.href = returnPath;
		},
	};
}
