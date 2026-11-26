import { expect, test } from "bun:test";
import { cron } from "./cron";

cron.post("/security-probe", (c) => c.json({ ok: true }));
test("cron work requires a configured, exact shared credential", async () => {
	const original = process.env.CRON_SECRET;
	try {
		delete process.env.CRON_SECRET;
		expect(
			(await cron.request("/security-probe", { method: "POST" })).status
		).toBe(401);
		process.env.CRON_SECRET = "cron-fixture-key";
		expect(
			(await cron.request("/security-probe", { method: "POST" })).status
		).toBe(401);
		expect(
			(
				await cron.request("/security-probe", {
					method: "POST",
					headers: { "x-cron-secret": "cron-fixture-no!" },
				})
			).status
		).toBe(401);
		expect(
			(
				await cron.request("/security-probe", {
					method: "POST",
					headers: { "x-cron-secret": "cron-fixture-key" },
				})
			).status
		).toBe(200);
	} finally {
		if (original === undefined) {
			delete process.env.CRON_SECRET;
		} else {
			process.env.CRON_SECRET = original;
		}
	}
});
