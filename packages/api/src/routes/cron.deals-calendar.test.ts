import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { cronPost } from "../../test-fixtures/cron-requests.ts";

const original = savedEnv("CRON_SECRET");
const connectMongo = mock(async () => ({}));
const runDealsCalendar = mock(async (options: { dryRun?: boolean }) => ({
	now: "2026-11-29T01:00:00.000Z",
	dryRun: options.dryRun ?? false,
	campaigns: [{ slug: "12-12-2026", from: "upcoming", to: "open" }],
	dealsExpiredPastEnd: 2,
	dealsExpiredCampaignEnded: 0,
}));

mock.module("@updatenight/db", () => ({ connectMongo }));
mock.module("@updatenight/db/deals-calendar-job", () => ({
	describeDealsCalendar: () => [],
	runDealsCalendar,
}));

const { cron } = await import("./cron.ts");

beforeEach(() => {
	process.env.CRON_SECRET = "cron-fixture-key";
	runDealsCalendar.mockClear();
});

afterAll(original.restore);

test("the deals calendar runs only with the cron credential", async () => {
	const anonymous = await cronPost(cron, "/deals-calendar");
	const wrong = await cronPost(cron, "/deals-calendar", "cron-fixture-no!");
	expect(anonymous.status).toBe(401);
	expect(wrong.status).toBe(401);
	expect(runDealsCalendar).not.toHaveBeenCalled();
});

test("the deals calendar reports its moves, and dryRun=1 asks for a dry run", async () => {
	const response = await cronPost(cron, "/deals-calendar", "cron-fixture-key");
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({
		ok: true,
		dryRun: false,
		dealsExpiredPastEnd: 2,
	});
	await cronPost(cron, "/deals-calendar?dryRun=1", "cron-fixture-key");
	expect(runDealsCalendar.mock.calls.at(-1)?.[0]).toEqual({ dryRun: true });
});
