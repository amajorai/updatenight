/** How long an answer is kept. */
const KEEP_MS = 60_000;
/** How long the last answer is used after a read that failed. */
const RETRY_MS = 5000;

/**
 * A switch of the API that is asked on every render: the answer is kept for
 * a minute. `ask` gives null when the API could not answer; the last known
 * answer then stays, or off when there is none, and it is asked again soon.
 */
export function keptSwitch(
	ask: () => Promise<boolean | null>,
	now: () => number = Date.now
): () => Promise<boolean> {
	let known: { on: boolean; until: number } | null = null;
	let pending: Promise<boolean> | null = null;
	return async () => {
		if (known && now() < known.until) {
			return known.on;
		}
		pending ??= ask().then((answer) => {
			const on = answer ?? known?.on ?? false;
			known = { on, until: now() + (answer === null ? RETRY_MS : KEEP_MS) };
			pending = null;
			return on;
		});
		return await pending;
	};
}
