import { expect, test } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { cronPost } from "../../test-fixtures/cron-requests.ts";
import { cron } from "./cron";

cron.post("/security-probe", (c) => c.json({ ok: true }));
test("cron work requires a configured, exact shared credential", async () => {
	const original = savedEnv("CRON_SECRET");
	try {
		delete process.env.CRON_SECRET;
		expect((await cronPost(cron, "/security-probe")).status).toBe(401);
		process.env.CRON_SECRET = "cron-fixture-key";
		expect((await cronPost(cron, "/security-probe")).status).toBe(401);
		expect(
			(await cronPost(cron, "/security-probe", "cron-fixture-no!")).status
		).toBe(401);
		expect(
			(await cronPost(cron, "/security-probe", "cron-fixture-key")).status
		).toBe(200);
	} finally {
		original.restore();
	}
});
