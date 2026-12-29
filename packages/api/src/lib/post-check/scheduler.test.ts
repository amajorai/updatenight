import { describe, expect, it, mock } from "bun:test";
import type { PostCheckStats } from "./job.ts";
import {
	POST_CHECK_FIRST_TICK_MS,
	POST_CHECK_TICK_MS,
	startPostCheck,
	startPostCheckInServer,
} from "./scheduler.ts";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const QUIET: PostCheckStats = { checked: 2, failed: 0, held: 0 };

function scheduler(run: () => Promise<PostCheckStats>) {
	const timers: { ms: number; work: () => void }[] = [];
	const lines: string[] = [];
	const started = startPostCheck({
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

describe("the post check in the server", () => {
	it("runs again and again until it stops, and says nothing of a quiet run", async () => {
		const run = mock(async () => QUIET);
		const { lines, stop, timers } = scheduler(run);
		expect(timers.map(({ ms }) => ms)).toEqual([POST_CHECK_FIRST_TICK_MS]);
		timers[0]?.work();
		await flush();
		expect(run).toHaveBeenCalledTimes(1);
		expect(timers.at(-1)?.ms).toBe(POST_CHECK_TICK_MS);
		expect(lines).toEqual([]);
		stop();
		timers.at(-1)?.work();
		await flush();
		expect(timers).toHaveLength(2);
	});

	it("goes on after a run that failed, and reports held posts", async () => {
		const run = mock(async () => ({ ...QUIET, held: 1 }));
		run.mockImplementationOnce(() =>
			Promise.reject(new Error("database away"))
		);
		const { lines, tick } = scheduler(run);
		await tick();
		await tick();
		expect(lines).toEqual([
			"run failed: database away",
			"2 checked, 1 held, 0 failed",
		]);
	});

	it("does not start while the switch is off", async () => {
		expect(await startPostCheckInServer({ OPENCODE_API_KEY: "test-key" })).toBe(
			false
		);
	});
});
