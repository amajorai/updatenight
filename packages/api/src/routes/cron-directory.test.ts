import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { z } from "zod";
import { cronPost } from "../../test-fixtures/cron-requests.ts";

// The directory backfills behind the cron credential. The jobs are stubbed
// (the scraper tests cover what they write); these tests cover who may start
// them, what the routes hand on and what they answer.
const SECRET = "cron-directory-fixture-credential";
const GAPS = { emptyLibraries: 3, libraries: 9 };
const FILL = { empty: 3, taken: 2, filled: 1, published: 14 };
const MAKERS = {
	tools: 12,
	linked: 9,
	created: 2,
	matched: 5,
	skipped: 1,
	unlinked: 2,
	reasons: { "no address": 2 },
	unmarked: 0,
	errors: 0,
};
const BACKLOG = { inserted: 40, known: 2, messages: 50, urls: 42 };

const PICTURES = { cards: 9, replaced: 2, stopped: false, taken: 2 };

class FillLibrariesBusyError extends Error {}
class NoBrowserError extends Error {}
class PictureJobBusyError extends Error {}

let failure: Error | null = null;
const answer =
	<Result>(result: Result) =>
	(..._args: unknown[]): Promise<Result> =>
		failure ? Promise.reject(failure) : Promise.resolve(result);

const runDirectoryGaps = mock(answer(GAPS));
const runFillLibraries = mock(answer(FILL));
const runMakerBackfill = mock(answer({ ...MAKERS, brandIds: ["brand-1"] }));
const runPictureJob = mock(answer(PICTURES));
const runTelegramBacklog = mock(answer(BACKLOG));
const jobs = [
	runDirectoryGaps,
	runFillLibraries,
	runMakerBackfill,
	runPictureJob,
	runTelegramBacklog,
];

mock.module("@updatenight/scraper", () => ({
	FillLibrariesBusyError,
	NoBrowserError,
	PictureJobBusyError,
	runDirectoryGaps,
	runFillLibraries,
	runMakerBackfill,
	runPictureJob,
	runTelegramBacklog,
	TELEGRAM_BACKLOG_CHANNELS: ["news", "vault"],
	telegramExportSchema: z.object({ messages: z.array(z.unknown()).min(1) }),
}));
mock.module("@updatenight/db", () => ({
	connectMongo: () => Promise.resolve(),
}));

const { cron } = await import("./cron.ts");

const originalSecret = savedEnv("CRON_SECRET");

beforeEach(() => {
	process.env.CRON_SECRET = SECRET;
	failure = null;
	for (const job of jobs) {
		job.mockClear();
	}
});

afterAll(() => {
	originalSecret.restore();
});

function run(path: string, secret: string | null = SECRET) {
	return cronPost(cron, path, secret);
}

function sendBacklog(query: string, body: string) {
	return cron.request(`/telegram-backlog${query}`, {
		body,
		headers: { "content-type": "application/json", "x-cron-secret": SECRET },
		method: "POST",
	});
}

function expectNothingStarted() {
	for (const job of jobs) {
		expect(job).not.toHaveBeenCalled();
	}
}

const PICTURE_PATHS = [
	"/cover-cards",
	"/cover-cards/undo",
	"/component-previews",
	"/component-previews/undo",
];

const PATHS = [
	...PICTURE_PATHS,
	"/directory-gaps",
	"/component-libraries",
	"/makers",
	"/telegram-backlog?channel=vault",
];

describe("who may start a directory backfill", () => {
	it.each(PATHS)("refuses %s without the right credential", async (path) => {
		for (const secret of [null, `${SECRET}x`, "undefined"]) {
			const response = await run(path, secret);

			expect(response.status).toBe(401);
			expect(await response.json()).toEqual({ error: "Unauthorized" });
		}
		delete process.env.CRON_SECRET;

		expect((await run(path)).status).toBe(401);
		expectNothingStarted();
	});

	it.each(PATHS)("has no way into %s by GET", async (path) => {
		const response = await cron.request(path, {
			headers: { "x-cron-secret": SECRET },
		});

		expect(response.status).toBe(404);
		expectNothingStarted();
	});
});

describe("dryRun and limit", () => {
	it.each([
		"/component-libraries?dryRun=yes",
		"/cover-cards?dryRun=true",
		"/cover-cards/undo?dryRun=true",
		"/component-previews?limit=0",
		"/component-libraries?limit=0",
		"/makers?dryRun=true",
		"/makers?limit=1.5",
		"/telegram-backlog?channel=vault&dryRun=2",
		"/telegram-backlog?channel=vault&limit=5",
	])("refuses %s before anything runs", async (path) => {
		expect((await run(path)).status).toBe(400);
		expectNothingStarted();
	});

	it("hands both to the library and publisher backfills", async () => {
		const libraries = await run("/component-libraries?dryRun=1&limit=2");
		const makers = await run("/makers?limit=25");

		expect(await libraries.json()).toEqual({ ok: true, dryRun: true, ...FILL });
		expect(runFillLibraries.mock.calls).toEqual([[{ dryRun: true, limit: 2 }]]);
		// The counts only, whatever else the sweep returns.
		expect(await makers.json()).toEqual({ ok: true, dryRun: false, ...MAKERS });
		expect(runMakerBackfill.mock.calls).toEqual([
			[{ dryRun: false, limit: 25 }],
		]);
	});
});

describe("the picture backfills", () => {
	it.each([
		["/cover-cards", "cover", false],
		["/cover-cards/undo", "cover", true],
		["/component-previews", "preview", false],
		["/component-previews/undo", "preview", true],
	])("%s starts its own job with both options", async (path, job, undo) => {
		const response = await run(`${path}?dryRun=1&limit=2`);

		expect(await response.json()).toEqual({
			ok: true,
			dryRun: true,
			...PICTURES,
		});
		expect(runPictureJob.mock.calls).toEqual([
			[job, { dryRun: true, limit: 2, undo }],
		]);
	});

	it.each(PICTURE_PATHS)("%s says why it did not run", async (path) => {
		const reasons: [Error, number][] = [
			[new PictureJobBusyError("busy"), 409],
			[new NoBrowserError("no browser"), 503],
			[new Error("database unreachable"), 500],
		];
		for (const [error, status] of reasons) {
			failure = error;
			const response = await run(path);

			expect(response.status).toBe(status);
			expect(await response.json()).toEqual({ error: error.message });
		}
	});
});

describe("the directory backfills", () => {
	it("answers the gap counts", async () => {
		expect(await (await run("/directory-gaps")).json()).toEqual({
			ok: true,
			...GAPS,
		});
	});

	it("answers 409 while the libraries are being filled", async () => {
		failure = new FillLibrariesBusyError("busy");
		const response = await run("/component-libraries");

		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({ error: "busy" });
	});

	it.each([
		"/directory-gaps",
		"/component-libraries",
		"/makers",
	])("answers 500 with the reason when %s fails", async (path) => {
		failure = new Error("database unreachable");
		const response = await run(path);

		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({ error: "database unreachable" });
	});

	it("hands a Telegram export to the ingest", async () => {
		const body = { messages: [{ id: 1 }] };
		const response = await sendBacklog(
			"?channel=vault&dryRun=1",
			JSON.stringify(body)
		);

		expect(await response.json()).toEqual({
			ok: true,
			dryRun: true,
			channel: "vault",
			...BACKLOG,
		});
		expect(runTelegramBacklog.mock.calls).toEqual([
			[body, { channel: "vault", dryRun: true }],
		]);
	});

	it.each([
		["", '{"messages":[{}]}'],
		["?channel=other", '{"messages":[{}]}'],
		["?channel=vault", "not json"],
		["?channel=vault", '{"messages":[]}'],
		["?channel=vault", "[]"],
	])("refuses a backlog with %p and body %p", async (query, body) => {
		expect((await sendBacklog(query, body)).status).toBe(400);
		expectNothingStarted();
	});
});
