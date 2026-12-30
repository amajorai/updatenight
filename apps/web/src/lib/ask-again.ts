/**
 * One call at a time of something several parts of a page ask for. `join`
 * takes the answer that is on its way, if there is one. `after` is for right
 * after a change: an answer on its way may be from before it, so it waits
 * for that one and then asks once more.
 */
export function askOnce(load: () => Promise<void>) {
	let pending: Promise<void> | null = null;
	let next: Promise<void> | null = null;

	function join(): Promise<void> {
		pending ??= load().finally(() => {
			pending = null;
		});
		return pending;
	}

	function after(): Promise<void> {
		if (!pending) {
			return join();
		}
		next ??= pending
			.catch(() => undefined)
			.then(() => {
				next = null;
				return join();
			});
		return next;
	}

	return { after, join };
}
