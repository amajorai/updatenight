import type { CheckPicture } from "./picture-check.ts";

/**
 * The waits before an address is asked for again. Our own storage answers 429
 * after about 600 quick requests, and a run reads thousands of its files.
 */
const WAITS_MS = [5000, 15_000, 30_000, 60_000, 60_000];
/** A host may ask for a longer wait, up to this. */
const MAX_WAIT_MS = 120_000;

/**
 * `check` that waits when a host says that it gets too many requests, and
 * then asks again. All checks of that host wait together. A host that still
 * refuses after the last wait is asked once per address, without waiting,
 * until it answers again.
 */
export function waitForBusyHosts(
	check: CheckPicture,
	sleep: (ms: number) => Promise<void>
): CheckPicture {
	const pauses = new Map<string, Promise<void>>();
	const refusing = new Set<string>();

	const pause = (host: string, ms: number) => {
		if (!pauses.has(host)) {
			pauses.set(
				host,
				sleep(ms).finally(() => pauses.delete(host))
			);
		}
	};

	return async (url) => {
		const { host } = new URL(url);
		for (let tries = 0; ; tries += 1) {
			await pauses.get(host);
			const found = await check(url);
			if (!found.busy) {
				refusing.delete(host);
				return found;
			}
			const wait = WAITS_MS[tries];
			if (wait === undefined) {
				refusing.add(host);
			}
			if (wait === undefined || refusing.has(host)) {
				return found;
			}
			pause(host, Math.min(Math.max(wait, found.waitMs ?? 0), MAX_WAIT_MS));
		}
	};
}
