import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { cronPost } from "../../test-fixtures/cron-requests.ts";

// The reference import behind the cron credential. The import is stubbed (the
// scraper tests cover what it reads and that a dry run writes nothing); these
// tests cover who may start it and what the route hands to it.
const SECRET = "cron-reference-import-fixture";
const COUNTS = { links: 9, newLinks: 4, taking: 4 };

class ReferenceImportOffError extends Error {}
class ReferenceImportBusyError extends Error {
	readonly jobId = "job7";
}

let failure: Error | null = null;
const countReferences = mock((_options: object) => Promise.resolve(COUNTS));
const startReferenceImport = mock((_trigger: string, _options: object) =>
	failure
		? Promise.reject(failure)
		: Promise.resolve({ done: Promise.resolve(), jobId: "job1" })
);

mock.module("@updatenight/scraper", () => ({
	countReferences,
	MAX_REFERENCE_LIMIT: 200,
	ReferenceImportBusyError,
	ReferenceImportOffError,
	startReferenceImport,
}));

const { cron } = await import("./cron.ts");

const originalSecret = savedEnv("CRON_SECRET");

beforeEach(() => {
	process.env.CRON_SECRET = SECRET;
	failure = null;
	countReferences.mockClear();
	startReferenceImport.mockClear();
});

afterAll(originalSecret.restore);

const run = (query = "", secret: string | null = SECRET) =>
	cronPost(cron, `/reference-import${query}`, secret);

function expectNothingStarted() {
	expect(countReferences).not.toHaveBeenCalled();
	expect(startReferenceImport).not.toHaveBeenCalled();
}

describe("POST /cron/reference-import", () => {
	it.each([
		null,
		"wrong-reference-import-key",
	])("refuses a call without the credential, dry run or not (%p)", async (secret) => {
		expect((await run("", secret)).status).toBe(401);
		expect((await run("?dryRun=1", secret)).status).toBe(401);
		expectNothingStarted();
	});

	it("a dry run only counts", async () => {
		const response = await run("?backfill=1&dryRun=1&limit=50");
		expect(await response.json()).toEqual({
			ok: true,
			dryRun: true,
			...COUNTS,
		});
		expect(countReferences).toHaveBeenCalledWith({ backfill: true, limit: 50 });
		expect(startReferenceImport).not.toHaveBeenCalled();
	});

	it("starts a run and answers its job", async () => {
		const response = await run("?backfill=1&limit=200");
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true, jobId: "job1" });
		expect(startReferenceImport).toHaveBeenCalledWith("backfill", {
			backfill: true,
			limit: 200,
		});
		await run();
		expect(startReferenceImport).toHaveBeenLastCalledWith("hand", {
			backfill: false,
			limit: undefined,
		});
	});

	it.each([
		"?limit=0",
		"?limit=201",
		"?limit=",
		"?limit=ten",
		"?limit=1e2",
		"?dryRun=true",
		"?backfill=yes",
	])("refuses %s, so a typing mistake never starts a run", async (query) => {
		expect((await run(query)).status).toBe(400);
		expectNothingStarted();
	});

	it("says that the switch is off", async () => {
		failure = new ReferenceImportOffError("REFERENCE_IMPORT_ENABLED is off");
		const response = await run();
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			ok: false,
			skipped: "REFERENCE_IMPORT_ENABLED is off",
		});
	});

	it("names the run in progress", async () => {
		failure = new ReferenceImportBusyError("already running");
		const response = await run();
		expect(response.status).toBe(409);
		expect(await response.json()).toMatchObject({ jobId: "job7", ok: false });
	});

	it("answers 500 when the run cannot start", async () => {
		failure = new Error("database down");
		const response = await run();
		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({
			ok: false,
			error: "database down",
		});
	});
});
