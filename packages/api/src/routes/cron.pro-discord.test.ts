import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { cronPost } from "../../test-fixtures/cron-requests.ts";

// The cron route of the private Discord group: closed without the shared
// credential, a 404 while the group is off, and a dry run that only counts.
// No place is due here, so Discord is never asked.

const countDocuments = mock((_filter: Record<string, unknown>) =>
	Promise.resolve(2)
);
const findOneAndUpdate = mock((..._args: unknown[]) => ({
	lean: () => Promise.resolve(null),
}));

mock.module("@updatenight/db", () => ({
	connectMongo: () => Promise.resolve(),
	ProDiscordSeat: { countDocuments, findOneAndUpdate },
}));

const { cron } = await import("./cron.ts");

const SECRET = "cron-test-value";
const SETTINGS: Record<string, string> = {
	CORS_ORIGIN: "https://updatenight.example",
	CRON_SECRET: SECRET,
	DISCORD_PRO_BOT_TOKEN: "bot-token",
	DISCORD_PRO_CLIENT_ID: "111111111111111111",
	DISCORD_PRO_CLIENT_SECRET: "s".repeat(32),
	DISCORD_PRO_ENABLED: "true",
	DISCORD_PRO_GUILD_ID: "222222222222222222",
	DISCORD_PRO_ROLE_ID: "333333333333333333",
};
const env = savedEnv(...Object.keys(SETTINGS));

beforeEach(() => {
	Object.assign(process.env, SETTINGS);
	countDocuments.mockClear();
	findOneAndUpdate.mockClear();
});
afterEach(env.restore);

describe("POST /cron/pro-discord", () => {
	it("needs the cron credential", async () => {
		expect((await cronPost(cron, "/pro-discord")).status).toBe(401);
		expect((await cronPost(cron, "/pro-discord", "wrong")).status).toBe(401);
		expect(findOneAndUpdate).not.toHaveBeenCalled();
	});

	it("is a 404 while the group is off", async () => {
		process.env.DISCORD_PRO_ENABLED = "false";
		expect((await cronPost(cron, "/pro-discord", SECRET)).status).toBe(404);
		expect(countDocuments).not.toHaveBeenCalled();
	});

	it("only counts in a dry run", async () => {
		const res = await cronPost(cron, "/pro-discord?dryRun=1", SECRET);
		expect(await res.json()).toEqual({
			dryRun: true,
			due: 2,
			joined: 2,
			joining: 2,
		});
		expect(findOneAndUpdate).not.toHaveBeenCalled();
		const wrong = await cronPost(cron, "/pro-discord?dryRun=yes", SECRET);
		expect(wrong.status).toBe(400);
	});

	it("works through the places that are due", async () => {
		const res = await cronPost(cron, "/pro-discord", SECRET);
		expect(await res.json()).toEqual({ checked: 0 });
		expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
	});
});
