import { describe, expect, it, mock } from "bun:test";
import { securityFeedConfig } from "./config.ts";
import {
	SECURITY_FEED_FIRST_TICK_MS,
	SECURITY_FEED_TICK_MS,
	startSecurityFeed,
	startSecurityFeedInServer,
} from "./scheduler.ts";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function scheduler(run: () => Promise<unknown>) {
	const timers: { ms: number; work: () => void }[] = [];
	const lines: string[] = [];
	const started = startSecurityFeed({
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

describe("the settings of the security feed", () => {
	it("are off unless the switch is exactly true", () => {
		for (const value of [undefined, "", "false", "1", "TRUE", "yes"]) {
			expect(securityFeedConfig({ SECURITY_FEED_ENABLED: value })).toBeNull();
		}
	});

	it("read more per run with a token", () => {
		const plain = securityFeedConfig({ SECURITY_FEED_ENABLED: "true" });
		const known = securityFeedConfig({
			GITHUB_PUBLIC_TOKEN: " fixture ",
			SECURITY_FEED_ENABLED: "true",
		});
		expect(plain?.token).toBeNull();
		expect(known?.token).toBe("fixture");
		expect(known?.maxPages).toBeGreaterThan(plain?.maxPages ?? 0);
	});
});

describe("the security feed in the server", () => {
	it("waits after the start, then looks every hour until it stops", async () => {
		const run = mock(async () => null);
		const { stop, timers } = scheduler(run);
		expect(timers.map(({ ms }) => ms)).toEqual([SECURITY_FEED_FIRST_TICK_MS]);
		timers[0]?.work();
		await flush();
		expect(run).toHaveBeenCalledTimes(1);
		expect(timers.at(-1)?.ms).toBe(SECURITY_FEED_TICK_MS);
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
		expect(lines).toEqual(["run failed: database away"]);
		expect(timers).toHaveLength(2);
	});

	it("does not start while it is off", async () => {
		expect(await startSecurityFeedInServer({})).toBe(false);
	});
});
