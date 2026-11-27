import { afterAll, beforeEach, expect, mock, test } from "bun:test";

const original = process.env.CRON_SECRET;
const connectMongo = mock(async () => ({}));
const expireSponsorships = mock(async () => 2);

mock.module("@updatenight/db", () => ({ connectMongo }));
mock.module("@updatenight/payments/sponsored-entries", () => ({
	expireSponsorships,
}));

const { cron } = await import("./cron.ts");

beforeEach(() => {
	process.env.CRON_SECRET = "cron-fixture-key";
	connectMongo.mockClear();
	expireSponsorships.mockClear();
});

afterAll(() => {
	if (original === undefined) {
		delete process.env.CRON_SECRET;
	} else {
		process.env.CRON_SECRET = original;
	}
});

test("the sponsorship sweep runs only with the cron credential", async () => {
	const anonymous = await cron.request("/sponsorships-expire", {
		method: "POST",
	});
	const wrong = await cron.request("/sponsorships-expire", {
		method: "POST",
		headers: { "x-cron-secret": "cron-fixture-no!" },
	});

	expect(anonymous.status).toBe(401);
	expect(wrong.status).toBe(401);
	expect(expireSponsorships).not.toHaveBeenCalled();
});

test("the sponsorship sweep ends what has run out and reports how many", async () => {
	const response = await cron.request("/sponsorships-expire", {
		method: "POST",
		headers: { "x-cron-secret": "cron-fixture-key" },
	});

	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ ok: true, expired: 2 });
	expect(expireSponsorships).toHaveBeenCalledTimes(1);
});
