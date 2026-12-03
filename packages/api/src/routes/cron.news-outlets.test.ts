import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { cronPost } from "../../test-fixtures/cron-requests.ts";

// The outlet sweep behind the cron credential. The sweep itself is stubbed
// (the scraper tests cover what it links and that a dry run writes nothing);
// these tests cover who may start it and what the route hands to it.
const SECRET = "cron-outlets-fixture-credential";
const PATH = "/news-outlets";

const SWEEP_RESULT = {
	stories: 40,
	linked: 31,
	created: 6,
	matched: 4,
	unlinked: 9,
	errors: 0,
};

let failure: Error | null = null;
let sweepAnswer: Record<string, unknown> = SWEEP_RESULT;
const runOutletBackfill = mock(
	(_options: { dryRun?: boolean; limit?: number }) =>
		failure ? Promise.reject(failure) : Promise.resolve(sweepAnswer)
);
// The route must not reach the database on its own: every model is missing.
const connectMongo = mock(() => Promise.resolve());

mock.module("@updatenight/scraper", () => ({ runOutletBackfill }));
mock.module("@updatenight/db", () => ({ connectMongo }));

const { cron } = await import("./cron.ts");

const originalSecret = savedEnv("CRON_SECRET");

beforeEach(() => {
	process.env.CRON_SECRET = SECRET;
	failure = null;
	sweepAnswer = SWEEP_RESULT;
	runOutletBackfill.mockClear();
	connectMongo.mockClear();
});

afterAll(() => {
	originalSecret.restore();
});

function run(query = "", secret: string | null = SECRET) {
	return cronPost(cron, `${PATH}${query}`, secret);
}

async function expectRefused(response: Response | Promise<Response>) {
	const refused = await response;
	expect(refused.status).toBe(401);
	// Nothing about the sweep or the reason is in the answer.
	expect(await refused.json()).toEqual({ error: "Unauthorized" });
	expect(runOutletBackfill).not.toHaveBeenCalled();
	expect(connectMongo).not.toHaveBeenCalled();
}

describe("who may start the outlet sweep", () => {
	it("refuses a request without the credential", async () => {
		await expectRefused(run("", null));
		await expectRefused(run("?dryRun=1", null));
	});

	it("refuses an empty credential", async () => {
		await expectRefused(
			cron.request(PATH, { method: "POST", headers: { "x-cron-secret": "" } })
		);
	});

	it.each([
		["one character longer", `${SECRET}x`],
		["one character shorter", SECRET.slice(0, -1)],
		["of the same length", `${SECRET.slice(0, -1)}X`],
		["in another case", SECRET.toUpperCase()],
		["with a space in place of a dash", SECRET.replace("-", " ")],
		["twice", `${SECRET}${SECRET}`],
		["a common guess", "undefined"],
	])("refuses a wrong credential: %s", async (_name, secret) => {
		await expectRefused(run("", secret));
	});

	it("refuses every request while no credential is configured", async () => {
		delete process.env.CRON_SECRET;

		await expectRefused(run("", null));
		await expectRefused(run("", SECRET));
		await expectRefused(run("", "undefined"));
	});

	it("refuses every request while the configured credential is empty", async () => {
		process.env.CRON_SECRET = "";

		await expectRefused(run("", null));
		await expectRefused(run("", SECRET));
		await expectRefused(
			cron.request(PATH, { method: "POST", headers: { "x-cron-secret": "" } })
		);
	});

	it("takes the credential from its header only", async () => {
		const elsewhere = [
			cron.request(`${PATH}?x-cron-secret=${SECRET}`, { method: "POST" }),
			cron.request(`${PATH}?secret=${SECRET}`, { method: "POST" }),
			cron.request(PATH, {
				method: "POST",
				headers: { Authorization: `Bearer ${SECRET}` },
			}),
			cron.request(PATH, {
				method: "POST",
				headers: { Cookie: `x-cron-secret=${SECRET}` },
			}),
			cron.request(PATH, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ "x-cron-secret": SECRET, secret: SECRET }),
			}),
		];
		for (const request of elsewhere) {
			await expectRefused(request);
		}
	});

	it("checks the credential before it reads the request", async () => {
		// A bad limit is a 400 only for a caller that holds the credential.
		await expectRefused(run("?limit=abc", null));
		await expectRefused(run("?dryRun=maybe", `${SECRET}x`));
	});

	it("has no way in by another method", async () => {
		for (const method of ["GET", "PUT", "DELETE", "PATCH"]) {
			await expectRefused(cron.request(PATH, { method }));
			const withSecret = await cron.request(PATH, {
				method,
				headers: { "x-cron-secret": SECRET },
			});

			expect(withSecret.status).toBe(404);
		}
		expect(runOutletBackfill).not.toHaveBeenCalled();
	});
});

describe("the outlet sweep with the credential", () => {
	it("runs the whole sweep for real and answers its counts", async () => {
		const response = await run();

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			ok: true,
			dryRun: false,
			stories: 40,
			linked: 31,
			created: 6,
			matched: 4,
			unlinked: 9,
			errors: 0,
		});
		expect(runOutletBackfill.mock.calls).toEqual([
			[{ dryRun: false, limit: undefined }],
		]);
		// The sweep opens the database itself; the route reads and writes none.
		expect(connectMongo).not.toHaveBeenCalled();
	});

	it("asks for a dry run only with dryRun=1, and says so in the answer", async () => {
		const dry = await run("?dryRun=1");

		expect(dry.status).toBe(200);
		expect(await dry.json()).toMatchObject({ ok: true, dryRun: true });
		expect(runOutletBackfill.mock.calls).toEqual([
			[{ dryRun: true, limit: undefined }],
		]);

		const real = await run("?dryRun=0");

		expect(await real.json()).toMatchObject({ ok: true, dryRun: false });
		expect(runOutletBackfill.mock.calls[1]).toEqual([
			{ dryRun: false, limit: undefined },
		]);
	});

	it.each([
		"true",
		"yes",
		"on",
		"TRUE",
		"2",
		"01",
		"1 ",
		"",
		"constructor",
	])("refuses dryRun=%p instead of writing", async (value) => {
		const response = await run(`?dryRun=${encodeURIComponent(value)}`);

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: "dryRun must be 0 or 1" });
		expect(runOutletBackfill).not.toHaveBeenCalled();
	});

	it("hands a limit to the sweep, with and without a dry run", async () => {
		await run("?limit=25");
		await run("?dryRun=1&limit=999999");

		expect(runOutletBackfill.mock.calls).toEqual([
			[{ dryRun: false, limit: 25 }],
			[{ dryRun: true, limit: 999_999 }],
		]);
	});

	it.each([
		"0",
		"-1",
		"1.5",
		"abc",
		"",
		"1e3",
		"0x10",
		"007",
		" 5",
		"5 ",
		"1000000",
		"Infinity",
	])("refuses limit=%p before the sweep", async (value) => {
		const response = await run(`?limit=${encodeURIComponent(value)}`);

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({
			error: "limit must be a whole number from 1 to 999999",
		});
		expect(runOutletBackfill).not.toHaveBeenCalled();
	});

	it("answers the six counts only, whatever else the sweep returns", async () => {
		sweepAnswer = {
			...SWEEP_RESULT,
			brandIds: ["brand-1"],
			outlets: [{ key: "techcrunch.com", name: "TechCrunch" }],
		};
		const body = (await (await run()).json()) as Record<string, unknown>;

		expect(Object.keys(body).sort()).toEqual([
			"created",
			"dryRun",
			"errors",
			"linked",
			"matched",
			"ok",
			"stories",
			"unlinked",
		]);
	});

	it("answers 500 with the reason when the sweep fails", async () => {
		failure = new Error("database unreachable");
		const response = await run();

		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({ error: "database unreachable" });
	});

	it("waits for the sweep before it answers", async () => {
		let finish: (value: Record<string, unknown>) => void = () => undefined;
		runOutletBackfill.mockImplementationOnce(
			() =>
				new Promise<Record<string, unknown>>((resolve) => {
					finish = resolve;
				})
		);
		let answered = false;
		const pending = Promise.resolve(run()).then((response) => {
			answered = true;
			return response;
		});
		await new Promise((resolve) => setTimeout(resolve, 20));

		expect(answered).toBe(false);
		finish(SWEEP_RESULT);
		expect((await pending).status).toBe(200);
	});
});
