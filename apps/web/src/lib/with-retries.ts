/** Waits before each quiet retry, so a short server blip never stops a list. */
const RETRY_DELAYS_MS = [1000, 3000];

/** Runs a load again, twice at most, before its error counts. */
export async function withRetries<T>(load: () => Promise<T>): Promise<T> {
	for (const delay of RETRY_DELAYS_MS) {
		try {
			return await load();
		} catch {
			await new Promise((resolve) => setTimeout(resolve, delay));
		}
	}
	return load();
}
