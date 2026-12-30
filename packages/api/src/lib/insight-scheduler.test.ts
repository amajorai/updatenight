import { describe, expect, it, mock } from "bun:test";
import {
	INSIGHT_FIRST_TICK_MS,
	INSIGHT_TICK_MS,
	startInsightRollup,
} from "./insight-scheduler.ts";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function scheduler(run: () => Promise<{ days: number; people: number }>) {
	const timers: { ms: number; work: () => void }[] = [];
	const lines: string[] = [];
	const started = startInsightRollup({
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

describe("the daily counts in the server", () => {
	it("waits after the start, then runs every hour until it stops", async () => {
		const run = mock(async () => ({ days: 0, people: 0 }));
		const { lines, stop, timers } = scheduler(run);
		expect(timers.map(({ ms }) => ms)).toEqual([INSIGHT_FIRST_TICK_MS]);
		timers[0]?.work();
		await flush();
		expect(run).toHaveBeenCalledTimes(1);
		expect(timers.at(-1)?.ms).toBe(INSIGHT_TICK_MS);
		expect(lines).toEqual([]);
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
		expect(lines).toEqual(["insights: database away"]);
		expect(timers).toHaveLength(2);
	});
});
