import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { cronPost } from "../../test-fixtures/cron-requests.ts";

const original = savedEnv("CRON_SECRET");
const seedDealCampaigns = mock(async (_now: Date, dryRun: boolean) => ({
	dryRun,
	inserted: ["bfcm-2027", "12-12-2027"],
	existing: [],
}));

mock.module("@updatenight/db", () => ({ connectMongo: async () => ({}) }));
mock.module("@updatenight/db/deals-seed", () => ({
	describeCampaignSeed: () => "",
	seedDealCampaigns,
}));

const { cron } = await import("./cron.ts");

beforeEach(() => {
	process.env.CRON_SECRET = "cron-fixture-key";
	seedDealCampaigns.mockClear();
});

afterAll(original.restore);

test("the deals seasons run only with the cron credential", async () => {
	const anonymous = await cronPost(cron, "/deals-seasons");
	const wrong = await cronPost(cron, "/deals-seasons", "cron-fixture-no!");
	expect(anonymous.status).toBe(401);
	expect(wrong.status).toBe(401);
	expect(seedDealCampaigns).not.toHaveBeenCalled();
});

test("the deals seasons report what they inserted, and dryRun=1 only counts", async () => {
	const response = await cronPost(cron, "/deals-seasons", "cron-fixture-key");
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({
		ok: true,
		dryRun: false,
		inserted: ["bfcm-2027", "12-12-2027"],
		existing: [],
	});
	await cronPost(cron, "/deals-seasons?dryRun=1", "cron-fixture-key");
	expect(seedDealCampaigns.mock.calls.map((call) => call[1])).toEqual([
		false,
		true,
	]);
});
