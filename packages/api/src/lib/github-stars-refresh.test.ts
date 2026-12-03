import { describe, expect, it } from "bun:test";
import {
	STARS_BATCH_WITH_TOKEN,
	STARS_BATCH_WITHOUT_TOKEN,
	STARS_FIRST_TICK_MS,
	STARS_TICK_MS,
	type StarsRefreshStats,
	startGithubStarsRefresh,
} from "./github-stars-refresh.ts";

const QUIET: StarsRefreshStats = {
	errors: 0,
	limited: false,
	read: 0,
	unavailable: 0,
	updated: 0,
};

function harness(
	source: Record<string, string | undefined>,
	run: (options: { limit: number }) => Promise<StarsRefreshStats>
) {
	const timers: { ms: number; work: () => void }[] = [];
	const lines: string[] = [];
	const cleared: unknown[] = [];
	const refresh = startGithubStarsRefresh(source, {
		run,
		log: (line) => lines.push(line),
		setTimer: (work, ms) => {
			const timer = { ms, work };
			timers.push(timer);
			return timer;
		},
		clearTimer: (timer) => cleared.push(timer),
	});
	return { cleared, lines, refresh, timers };
}

/** Lets the batch of a fired timer finish and the next timer be set. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("the hourly GitHub star refresh", () => {
	it("reads a small batch without a token and a large one with it", async () => {
		const limits: number[] = [];
		const run = (options: { limit: number }) => {
			limits.push(options.limit);
			return Promise.resolve(QUIET);
		};
		await harness({}, run).refresh.tick();
		await harness({ GITHUB_PUBLIC_TOKEN: "public-only" }, run).refresh.tick();
		expect(limits).toEqual([STARS_BATCH_WITHOUT_TOKEN, STARS_BATCH_WITH_TOKEN]);
	});

	it("waits after a start, then reads once an hour", async () => {
		let runs = 0;
		const { timers } = harness({}, () => {
			runs++;
			return Promise.resolve(QUIET);
		});
		expect(timers.map((timer) => timer.ms)).toEqual([STARS_FIRST_TICK_MS]);
		expect(runs).toBe(0);
		timers[0]?.work();
		await settle();
		expect(runs).toBe(1);
		expect(timers.map((timer) => timer.ms)).toEqual([
			STARS_FIRST_TICK_MS,
			STARS_TICK_MS,
		]);
	});

	it("keeps going after a failed batch and logs why", async () => {
		const { lines, timers } = harness({}, () =>
			Promise.reject(new Error("database is away"))
		);
		timers[0]?.work();
		await settle();
		expect(lines.at(-1)).toBe("github stars: database is away");
		expect(timers).toHaveLength(2);
	});

	it("says what a batch read, and stays quiet when nothing was due", async () => {
		const busy = harness({}, () =>
			Promise.resolve({ ...QUIET, read: 50, updated: 48, unavailable: 2 })
		);
		await busy.refresh.tick();
		expect(busy.lines.at(-1)).toBe("github stars: 48 read, 2 gone, 0 failed");

		const limited = harness({}, () =>
			Promise.resolve({ ...QUIET, limited: true })
		);
		await limited.refresh.tick();
		expect(limited.lines.at(-1)).toContain("stopped at the GitHub rate limit");

		const idle = harness({}, () => Promise.resolve(QUIET));
		await idle.refresh.tick();
		expect(idle.lines).toHaveLength(1);
	});

	it("sets no further timer once stopped", async () => {
		const { cleared, refresh, timers } = harness({}, () =>
			Promise.resolve(QUIET)
		);
		refresh.stop();
		expect(cleared).toEqual([timers[0]]);
		timers[0]?.work();
		await settle();
		expect(timers).toHaveLength(1);
	});
});
