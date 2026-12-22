/** The session read of the auth client, as far as the shell looks at it. */
export interface SessionRead {
	data: { user?: unknown } | null | undefined;
	error: { status?: number } | null | undefined;
	isPending: boolean;
}

/**
 * True when the session could not be read: no answer, or an error that says
 * nothing about the person. Only a 401, or an answer without a session,
 * means signed out.
 */
export function sessionUnread({
	data,
	error,
	isPending,
}: SessionRead): boolean {
	return !(isPending || data) && Boolean(error) && error?.status !== 401;
}

/** The waits before each new try of a failed session read. */
export const SESSION_RETRY_MS = [1500, 5000, 15_000] as const;

/**
 * One line of retries for the whole page: the rail and the tab bar both read
 * the session, and one new try serves both.
 */
export function createSessionRetry(
	later: (run: () => void, ms: number) => void = (run, ms) => {
		setTimeout(run, ms);
	}
) {
	let tries = 0;
	let waiting = false;
	return {
		/** The read worked: the next failure starts from the first wait. */
		reset() {
			tries = 0;
		},
		/** The read failed: asks again after a wait, a few times at most. */
		schedule(refetch: () => void) {
			const wait = SESSION_RETRY_MS[tries];
			if (waiting || wait === undefined) {
				return;
			}
			waiting = true;
			tries += 1;
			later(() => {
				waiting = false;
				refetch();
			}, wait);
		},
	};
}
