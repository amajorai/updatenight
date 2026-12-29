"use client";

import { useEffect, useRef } from "react";

/** The longest pause after checks that failed one after the other. */
const MAX_WAIT_MS = 5 * 60_000;

/**
 * Runs `check` at once and then every `everyMs` while the page is in view.
 * It pauses while the tab is hidden and runs again when the tab comes back.
 * Each failed check doubles the pause, so a busy API gets room.
 */
export function usePoll(check: () => Promise<void>, everyMs: number) {
	const latest = useRef(check);

	useEffect(() => {
		latest.current = check;
	}, [check]);

	useEffect(() => {
		let stopped = false;
		let running = false;
		let failures = 0;
		let timer: ReturnType<typeof setTimeout> | undefined;

		async function run() {
			clearTimeout(timer);
			if (stopped || running || document.visibilityState !== "visible") {
				return;
			}
			running = true;
			try {
				await latest.current();
				failures = 0;
			} catch {
				failures++;
			} finally {
				running = false;
			}
			if (!stopped) {
				timer = setTimeout(run, Math.min(everyMs * 2 ** failures, MAX_WAIT_MS));
			}
		}

		run();
		document.addEventListener("visibilitychange", run);
		return () => {
			stopped = true;
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", run);
		};
	}, [everyMs]);
}
