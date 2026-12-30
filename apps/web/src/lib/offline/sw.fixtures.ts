import { type FakeFetch, TEST_ORIGIN } from "./sw-harness";

// What more than one test file of the offline worker uses.
export const DAY = 86_400_000;

export function url(path: string, origin = TEST_ORIGIN): URL {
	return new URL(path, origin);
}

/** Waits until the clock has moved past the current millisecond, without a sleep. */
export async function nextMillisecond(): Promise<number> {
	const start = Date.now();
	let now = start;
	while (now === start) {
		await Promise.resolve();
		now = Date.now();
	}
	return now;
}

/** A fetch fake that answers from a table of URL to response factory. */
export function tableFetch(table: Record<string, () => Response>): FakeFetch {
	return (input) => {
		const key = typeof input === "string" ? input : input.url;
		const make = table[new URL(key, TEST_ORIGIN).href];
		return make
			? Promise.resolve(make())
			: Promise.reject(new TypeError("offline"));
	};
}
