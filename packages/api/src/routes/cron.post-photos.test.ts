import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { cronPost } from "../../test-fixtures/cron-requests.ts";

const original = savedEnv("CRON_SECRET");
const findLeftPhotos = mock(async (_apply: boolean) => ({
	checked: 3,
	ids: ["a"],
	left: 1,
}));
const checkWaitingPhotos = mock(async () => ({ failed: 0, settled: 1 }));

mock.module("@updatenight/db", () => ({ connectMongo: async () => ({}) }));
mock.module("../lib/hidden-photos.ts", () => ({
	checkWaitingPhotos,
	findLeftPhotos,
}));

const { cron } = await import("./cron.ts");
const KEY = "cron-fixture-key";
const REPORT = { checked: 3, ids: ["a"], left: 1, ok: true };

beforeEach(() => {
	process.env.CRON_SECRET = KEY;
	findLeftPhotos.mockClear();
	checkWaitingPhotos.mockClear();
});

afterAll(original.restore);

test("the look for left photos runs only with the cron credential", async () => {
	expect((await cronPost(cron, "/post-photos")).status).toBe(401);
	expect(findLeftPhotos).not.toHaveBeenCalled();
});

test("it only reports, unless it is told to hide them", async () => {
	const report = await cronPost(cron, "/post-photos", KEY);
	expect(await report.json()).toEqual(REPORT);
	expect(findLeftPhotos.mock.calls).toEqual([[false]]);
	expect(checkWaitingPhotos).not.toHaveBeenCalled();

	const applied = await cronPost(cron, "/post-photos?apply=1", KEY);
	expect(await applied.json()).toEqual({
		...REPORT,
		moved: { failed: 0, settled: 1 },
	});
	expect(findLeftPhotos.mock.calls[1]).toEqual([true]);
});

test("it does nothing for a value it does not know", async () => {
	const response = await cronPost(cron, "/post-photos?apply=yes", KEY);
	expect(response.status).toBe(400);
	expect(findLeftPhotos).not.toHaveBeenCalled();
});
