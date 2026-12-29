import { expect, test } from "bun:test";
import {
	aiSeconds,
	type LastScrape,
	MAX_SECONDS,
	waitForWindow,
} from "./scrape-window.ts";

const NOW = new Date("2026-12-30T12:00:00Z");
const scrape = (minutesAgo: number, status = "done"): LastScrape => ({
	createdAt: new Date(NOW.getTime() - minutesAgo * 60_000),
	status,
});

test("runs in full with no scrape yet or a long time until the next one", () => {
	expect(aiSeconds(null, 4, NOW)).toBe(MAX_SECONDS);
	expect(aiSeconds(scrape(30), 4, NOW)).toBe(MAX_SECONDS);
});

test("stops five minutes before the next scrape", () => {
	expect(aiSeconds(scrape(200), 4, NOW)).toBe(35 * 60);
});

test("waits while a scrape runs or is due soon", () => {
	expect(aiSeconds(scrape(10, "running"), 4, NOW)).toBeNull();
	expect(aiSeconds(scrape(225), 4, NOW)).toBeNull();
	expect(aiSeconds(scrape(250), 4, NOW)).toBeNull();
});

test("an old running row or a scheduler that is off does not block", () => {
	expect(aiSeconds(scrape(300, "running"), 4, NOW)).toBe(MAX_SECONDS);
	expect(aiSeconds(scrape(271), 4, NOW)).toBe(MAX_SECONDS);
});

test("goes on once the scrape ends, and gives up after 90 minutes", async () => {
	const answers = [scrape(10, "running"), scrape(10, "running"), scrape(10)];
	let sleeps = 0;
	const deps = {
		intervalHours: 4,
		log: () => undefined,
		now: () => NOW,
		sleep: () => {
			sleeps++;
			return Promise.resolve();
		},
	};
	const seconds = await waitForWindow({
		...deps,
		lastScrape: () => Promise.resolve(answers.shift() ?? null),
	});
	expect({ seconds, sleeps }).toEqual({ seconds: MAX_SECONDS, sleeps: 2 });
	await expect(
		waitForWindow({
			...deps,
			lastScrape: () => Promise.resolve(scrape(10, "running")),
		})
	).rejects.toThrow("90 minutes");
});
