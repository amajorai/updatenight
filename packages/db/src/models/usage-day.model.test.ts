import { describe, expect, it } from "bun:test";
import { BuilderProfile } from "./builder-profile.model";
import { UsageDay } from "./usage-day.model";

describe("token usage storage", () => {
	it("keeps one row per owner, day, tool, model and project", () => {
		const unique = UsageDay.schema
			.indexes()
			.find(
				([keys]) =>
					JSON.stringify(keys) ===
					JSON.stringify({ userId: 1, day: 1, tool: 1, model: 1, project: 1 })
			);

		expect(unique?.[1]).toMatchObject({ unique: true });
	});

	it("indexes the day for the leaderboard of a day or a week", () => {
		const keys = UsageDay.schema
			.indexes()
			.map(([indexKeys]) => JSON.stringify(indexKeys));

		expect(keys).toContain(JSON.stringify({ day: 1 }));
	});

	it("keeps sharing and the leaderboard off until the owner turns them on", () => {
		const profile = new BuilderProfile({
			displayName: "Ada",
			handle: "ada",
			userId: "user-ada",
		});

		expect(profile.get("usageSharing")).toBe(false);
		expect(profile.get("usageOnLeaderboard")).toBe(false);
	});

	it("refuses a tool the CLI does not read", () => {
		const row = new UsageDay({
			cacheReadTokens: 0,
			cacheWriteTokens: 0,
			costUsd: 0,
			day: "2026-12-11",
			inputTokens: 1,
			model: "m",
			outputTokens: 1,
			tool: "notepad",
			userId: "user-ada",
		});

		expect(row.validateSync()?.errors.tool).toBeDefined();
	});
});
