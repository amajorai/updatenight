import { describe, expect, it, mock } from "bun:test";
import type { EventWebhookStats } from "./job.ts";
import {
	EVENT_WEBHOOKS_FIRST_TICK_MS,
	EVENT_WEBHOOKS_TICK_MS,
	startEventWebhooks,
	startEventWebhooksInServer,
} from "./scheduler.ts";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const QUIET: EventWebhookStats = {
	added: 0,
	delivered: 0,
	failed: 0,
	turnedOff: 0,
};

function scheduler(run: () => Promise<EventWebhookStats>) {
	const timers: { ms: number; work: () => void }[] = [];
	const lines: string[] = [];
	const started = startEventWebhooks({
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

describe("the event webhook job in the server", () => {
	it("runs again and again until it stops, and says nothing of a quiet run", async () => {
		const run = mock(async () => QUIET);
		const { lines, stop, timers } = scheduler(run);
		expect(timers.map(({ ms }) => ms)).toEqual([EVENT_WEBHOOKS_FIRST_TICK_MS]);
		timers[0]?.work();
		await flush();
		expect(run).toHaveBeenCalledTimes(1);
		expect(timers.at(-1)?.ms).toBe(EVENT_WEBHOOKS_TICK_MS);
		expect(lines).toEqual([]);
		stop();
		timers.at(-1)?.work();
		await flush();
		expect(timers).toHaveLength(2);
	});

	it("goes on after a run that failed, and reports what it sent", async () => {
		const run = mock(async () => ({ ...QUIET, added: 2, delivered: 1 }));
		run.mockImplementationOnce(() =>
			Promise.reject(new Error("database away"))
		);
		const { lines, tick } = scheduler(run);
		await tick();
		await tick();
		expect(lines).toEqual([
			"run failed: database away",
			"2 added, 1 delivered, 0 failed, 0 turned off",
		]);
	});

	it("does not start while the switch is off or the key is missing", async () => {
		expect(await startEventWebhooksInServer({})).toBe(false);
		expect(
			await startEventWebhooksInServer({ EVENT_WEBHOOKS_ENABLED: "true" })
		).toBe(false);
	});
});
