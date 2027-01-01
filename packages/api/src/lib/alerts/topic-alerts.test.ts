import { beforeEach, describe, expect, it, mock } from "bun:test";
import { memoryModel } from "../../../test-fixtures/memory-model.ts";

// Who gets a daily topic summary, and that each day is given out once.

const settings = memoryModel([]);
const follows = memoryModel([]);

mock.module("@updatenight/db", () => ({
	AlertSettings: settings,
	connectMongo: () => Promise.resolve(),
	Follow: follows,
}));

const { claimSummary, giveSummaryBack, SUMMARY_TRIES, summaryReaders } =
	await import("./topic-alerts.ts");

const NOW = new Date("2026-12-30T02:00:00.000Z");
const LATER = new Date("2026-12-30T02:20:00.000Z");
const DAY = {
	before: new Date("2026-12-30T01:00:00.000Z"),
	day: "2026-12-30",
	from: new Date("2026-12-29T01:00:00.000Z"),
};
const YESTERDAY = new Date("2026-12-29T00:00:00.000Z");

const follow = (
	followerId: string,
	targetKind: string,
	targetId: string,
	dailySince?: Date
) =>
	follows.rows.push({
		_id: `${followerId}-${targetId}`,
		createdAt: YESTERDAY,
		followerId,
		targetId,
		targetKind,
		...(dailySince ? { dailySince } : {}),
	});

beforeEach(() => {
	settings.rows.length = 0;
	follows.rows.length = 0;
});

describe("claimSummary", () => {
	it("gives a day to one caller, and the next day again", async () => {
		expect(await claimSummary("ada", DAY.day, NOW)).toBe(true);
		expect(await claimSummary("ada", DAY.day, NOW)).toBe(false);
		expect(await claimSummary("ada", "2026-12-31", NOW)).toBe(true);
		expect(settings.rows).toHaveLength(1);
	});

	it("gives a failed one out again, a few times", async () => {
		expect(await claimSummary("ada", DAY.day, NOW)).toBe(true);
		await giveSummaryBack("ada", DAY.day, NOW);
		expect(await claimSummary("ada", DAY.day, NOW)).toBe(false);
		let now = LATER;
		let tries = 1;
		while (await claimSummary("ada", DAY.day, now)) {
			tries += 1;
			await giveSummaryBack("ada", DAY.day, now);
			now = new Date(now.getTime() + 1_200_000);
		}
		expect(tries).toBe(SUMMARY_TRIES);
	});
});

describe("summaryReaders", () => {
	it("is who turned a topic on before the day ended", async () => {
		follow("ada", "tag", "ai-agents", YESTERDAY);
		follow("ada", "category", "developer-tools", YESTERDAY);
		follow("ada", "tag", "off");
		follow("bob", "tag", "ai-agents", NOW);
		follow("cleo", "tag", "ai-agents", YESTERDAY);
		await claimSummary("cleo", DAY.day, NOW);
		const readers = await summaryReaders(DAY, NOW);
		expect(readers).toHaveLength(1);
		expect(readers[0]?.userId).toBe("ada");
		expect(readers[0]?.topics.map(({ key }) => key).toSorted()).toEqual([
			"ai-agents",
			"developer-tools",
		]);
	});
});
