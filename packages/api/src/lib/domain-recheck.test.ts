import { describe, expect, test } from "bun:test";
import {
	domainRecheckOn,
	RECHECK_FIRST_TICK_MS,
	RECHECK_TICK_MS,
	startDomainRecheck,
} from "./domain-recheck.ts";

describe("domainRecheckOn", () => {
	test("on by default, off only when switched off", () => {
		expect(domainRecheckOn({})).toBe(true);
		expect(domainRecheckOn({ DOMAIN_RECHECK_ENABLED: "true" })).toBe(true);
		for (const off of ["false", "0", "off", " OFF "]) {
			expect(domainRecheckOn({ DOMAIN_RECHECK_ENABLED: off })).toBe(false);
		}
	});
});

describe("startDomainRecheck", () => {
	test("waits for the first tick, then runs every half hour and logs only real work", async () => {
		const timers: { ms: number; work: () => void }[] = [];
		const lines: string[] = [];
		let runs = 0;
		const job = startDomainRecheck({
			run: () => {
				runs++;
				return Promise.resolve(
					runs === 1 ? { checked: 3, lapsed: 1 } : { checked: 0, lapsed: 0 }
				);
			},
			log: (line) => lines.push(line),
			setTimer: (work, ms) => {
				timers.push({ work, ms });
				return timers.length;
			},
			clearTimer: () => undefined,
		});
		expect(timers.map((t) => t.ms)).toEqual([RECHECK_FIRST_TICK_MS]);
		timers[0]?.work();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(runs).toBe(1);
		expect(lines).toEqual(["domains: 3 checked, 1 lost their badge"]);
		expect(timers.map((t) => t.ms)).toEqual([
			RECHECK_FIRST_TICK_MS,
			RECHECK_TICK_MS,
		]);
		timers[1]?.work();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(lines).toHaveLength(1);
		job.stop();
	});

	test("a failing run is logged and the next tick still comes", async () => {
		const timers: (() => void)[] = [];
		const lines: string[] = [];
		startDomainRecheck({
			run: () => Promise.reject(new Error("db down")),
			log: (line) => lines.push(line),
			setTimer: (work) => {
				timers.push(work);
				return timers.length;
			},
			clearTimer: () => undefined,
		});
		timers[0]?.();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(lines).toEqual(["domains: db down"]);
		expect(timers).toHaveLength(2);
	});

	test("stop clears the timer and schedules nothing more", () => {
		const cleared: unknown[] = [];
		const job = startDomainRecheck({
			run: () => Promise.resolve({ checked: 0, lapsed: 0 }),
			log: () => undefined,
			setTimer: () => "t1",
			clearTimer: (timer) => cleared.push(timer),
		});
		job.stop();
		expect(cleared).toEqual(["t1"]);
	});
});
