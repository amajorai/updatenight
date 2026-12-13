// The import routes and an unexpected failure: whatever throws, a database
// error that quotes an address included, the admin gets fixed words with a
// count, the run gets its audit line, and nothing of the failure's own
// message is answered, audited or printed. Every address here is made up.
import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import {
	answers,
	audits,
	auditsAtImport,
	call,
	called,
	resetAdminNewsletter,
} from "./admin-newsletter.fixtures.ts";

const ADDRESS = "made-up.reader@example.com";
/** What MongoDB says of a duplicate key: it quotes the value. */
const E11000 = `E11000 duplicate key error collection: updatenight.newslettersubscribers index: email_1 dup key: { email: "${ADDRESS}" }`;

const ROUTES = [
	{
		path: "/newsletter/import",
		body: { csv: ADDRESS, source: "substack" },
		meta: { source: "substack", characters: ADDRESS.length, mail: "none" },
		fake: "importSubscribers",
	},
	{
		path: "/newsletter/import/waitlist",
		body: {},
		meta: { source: "waitlist", mail: "confirm" },
		fake: "importWaitlist",
	},
] as const;

const CONSOLE_METHODS = ["debug", "error", "info", "log", "warn"] as const;
let printed: string[] = [];
let restore: (() => void)[] = [];

beforeEach(() => {
	resetAdminNewsletter();
	printed = [];
	restore = [];
	for (const name of CONSOLE_METHODS) {
		const spy = spyOn(console, name).mockImplementation(
			(...args: unknown[]) => {
				printed.push(args.map(String).join(" "));
			}
		);
		restore.push(() => spy.mockRestore());
	}
});

afterEach(() => {
	for (const undo of restore) {
		undo();
	}
});

/** Everything a request left behind: its answer, the audit log, the console. */
async function traces(response: Response): Promise<string> {
	return `${await response.clone().text()}\n${JSON.stringify(audits)}\n${printed.join("\n")}`;
}

describe("an unexpected failure of an import", () => {
	it("is answered in fixed words and audited, without the address, on both routes", async () => {
		for (const route of ROUTES) {
			resetAdminNewsletter();
			answers.importStopped = new Error(E11000);
			const response = await call(route.path, {
				method: "POST",
				body: { ...route.body, dryRun: false },
			});
			expect(response.status).toBe(503);
			expect(await response.clone().json()).toEqual({
				error:
					"The import stopped at an unexpected error with an unknown number of new readers written. Run it again: what is written stays, and nobody is added twice",
			});
			expect(audits).toEqual([
				expect.objectContaining({
					action: "newsletter.import.stopped",
					meta: { ...route.meta, dryRun: false, written: null },
				}),
			]);
			const all = await traces(response);
			expect(all).not.toContain(ADDRESS);
			expect(all).not.toContain("E11000");
		}
	});

	it("says that a dry run wrote nothing", async () => {
		for (const route of ROUTES) {
			resetAdminNewsletter();
			answers.importStopped = new Error(E11000);
			const response = await call(route.path, {
				method: "POST",
				body: { ...route.body, dryRun: true },
			});
			expect(response.status).toBe(503);
			expect(
				((await response.clone().json()) as { error: string }).error
			).toStartWith(
				"The import stopped at an unexpected error with 0 new readers written."
			);
			expect(audits[0]?.meta).toMatchObject({ dryRun: true, written: 0 });
			expect(await traces(response)).not.toContain(ADDRESS);
		}
	});

	it("is answered the same way when the database cannot be reached", async () => {
		for (const route of ROUTES) {
			resetAdminNewsletter();
			printed = [];
			// The connection fails for the run and for its audit line.
			answers.dbError = new Error(`connection lost while reading ${ADDRESS}`);
			const response = await call(route.path, {
				method: "POST",
				body: { ...route.body, dryRun: false },
			});
			expect(response.status).toBe(503);
			expect(
				((await response.clone().json()) as { error: string }).error
			).toStartWith(
				"The import stopped at an unexpected error with 0 new readers written."
			);
			expect(audits).toEqual([]);
			// The line that could not be written is named in the log, in fixed
			// words.
			expect(printed).toEqual([
				"[newsletter] the audit line of a stopped import could not be written",
			]);
			expect(await traces(response)).not.toContain(ADDRESS);
		}
	});
});

describe("the audit line of an import", () => {
	it("is written before a run's first write and gets the counts after", async () => {
		for (const route of ROUTES) {
			resetAdminNewsletter();
			const response = await call(route.path, {
				method: "POST",
				body: { ...route.body, dryRun: false },
			});
			expect(response.status).toBe(200);
			const result = (await response.json()) as { added: number };
			// When the import started to write, its line was there already:
			// who and what is known, no counts yet.
			expect(auditsAtImport).toEqual([
				[
					{
						actorId: "u1",
						action: "newsletter.import",
						meta: { ...route.meta, dryRun: false },
					},
				],
			]);
			// The same line, not a second one, holds the counts afterwards.
			expect(audits).toEqual([
				{
					actorId: "u1",
					action: "newsletter.import",
					meta: expect.objectContaining({
						...route.meta,
						dryRun: false,
						added: result.added,
					}),
				},
			]);
		}
	});

	it("is one line, written after the counting, for a dry run", async () => {
		for (const route of ROUTES) {
			resetAdminNewsletter();
			const response = await call(route.path, {
				method: "POST",
				body: { ...route.body, dryRun: true },
			});
			expect(response.status).toBe(200);
			expect(auditsAtImport).toEqual([[]]);
			expect(audits).toHaveLength(1);
			expect(audits[0]).toMatchObject({
				action: "newsletter.import.dry-run",
				meta: { ...route.meta, dryRun: true },
			});
		}
	});

	it("that cannot be written keeps the run from starting", async () => {
		for (const route of ROUTES) {
			resetAdminNewsletter();
			printed = [];
			answers.auditError = new Error(`audit failed near ${ADDRESS}`);
			const response = await call(route.path, {
				method: "POST",
				body: { ...route.body, dryRun: false },
			});
			expect(response.status).toBe(503);
			expect(await response.clone().json()).toEqual({
				error:
					"The import did not start: its audit line could not be written. Nothing was changed. Try again in a minute",
			});
			expect(called(route.fake)).toBeUndefined();
			expect(auditsAtImport).toEqual([]);
			expect(printed).toEqual([
				"[newsletter] the audit line of an import could not be written, so it did not start",
			]);
			expect(await traces(response)).not.toContain(ADDRESS);
		}
	});

	it("becomes the line of the stopped run when the run stops", async () => {
		for (const route of ROUTES) {
			resetAdminNewsletter();
			answers.importStopped = new Error(E11000);
			await call(route.path, {
				method: "POST",
				body: { ...route.body, dryRun: false },
			});
			expect(auditsAtImport[0]).toHaveLength(1);
			expect(audits).toHaveLength(1);
			expect(audits[0]?.action).toBe("newsletter.import.stopped");
		}
	});

	it("that cannot be completed still leaves the run its line and its answer", async () => {
		answers.auditUpdateError = new Error(`update failed near ${ADDRESS}`);
		const response = await call("/newsletter/import", {
			method: "POST",
			body: { csv: ADDRESS, source: "substack", dryRun: false },
		});
		expect(response.status).toBe(200);
		expect(audits).toEqual([
			expect.objectContaining({
				action: "newsletter.import",
				meta: {
					source: "substack",
					characters: ADDRESS.length,
					dryRun: false,
					mail: "none",
				},
			}),
		]);
		expect(printed).toEqual([
			"[newsletter] the audit line of an import could not be completed with its counts",
		]);
		expect(await traces(response)).not.toContain(ADDRESS);
	});
});
