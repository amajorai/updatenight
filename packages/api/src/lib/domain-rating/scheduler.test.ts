import { describe, expect, it, mock } from "bun:test";
import {
	RATING_FIRST_TICK_MS,
	RATING_TICK_MS,
	startDomainRating,
	startDomainRatingInServer,
} from "./scheduler.ts";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function scheduler(run: () => Promise<unknown>) {
	const timers: { ms: number; work: () => void }[] = [];
	const lines: string[] = [];
	const started = startDomainRating({
		clearTimer: () => undefined,
		log: (line) => lines.push(line),
		run,
		setTimer: (work, ms) => {
			timers.push({ ms, work });
			return timers.length;
		},
	});
	return { ...started, lines, timers };
}

describe("the domain rating check in the server", () => {
	it("waits after the start, then looks every hour until it stops", async () => {
		const run = mock(async () => null);
		const { stop, timers } = scheduler(run);
		expect(timers.map(({ ms }) => ms)).toEqual([RATING_FIRST_TICK_MS]);
		timers[0]?.work();
		await flush();
		expect(run).toHaveBeenCalledTimes(1);
		expect(timers.at(-1)?.ms).toBe(RATING_TICK_MS);
		stop();
		timers.at(-1)?.work();
		await flush();
		expect(timers).toHaveLength(2);
	});

	it("goes on after a run that failed", async () => {
		const { lines, timers } = scheduler(() =>
			Promise.reject(new Error("database away"))
		);
		timers[0]?.work();
		await flush();
		expect(lines).toEqual(["check failed: database away"]);
		expect(timers).toHaveLength(2);
	});

	it("does not start without the key", async () => {
		expect(
			await startDomainRatingInServer({ SITE_URL: "https://app.example.com" })
		).toBe(false);
	});
});
