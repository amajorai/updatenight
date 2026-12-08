/**
 * The ingest stage as a run calls it, reading a source file from a temp
 * folder (split from ingest.test.ts to keep each file under 500 lines).
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeTempFolder } from "@updatenight/config/testing/temp-folder";
import { fakeDeps, payloadOf } from "./fake-store.ts";
import { runIngest } from "./ingest.ts";

/** For the tests that write a temp file: a loaded disk can pass the default 5 s. */
const TEMP_FILE_TIMEOUT_MS = 30_000;

describe("ingest stage runs", () => {
	// Stays "" when the setup hook fails: then no test writes and the cleanup
	// deletes nothing (rm("") would delete the current folder).
	let dir = "";

	function tempPath(name: string): string {
		if (dir === "") {
			throw new Error("The temp folder of this test was not made.");
		}
		return join(dir, name);
	}

	beforeAll(async () => {
		dir = await mkdtemp(join(tmpdir(), "un-ingest-test-"));
	}, TEMP_FILE_TIMEOUT_MS);

	afterAll(async () => {
		if (dir !== "") {
			await removeTempFolder(dir);
		}
	}, TEMP_FILE_TIMEOUT_MS);

	test(
		"a Telegram export file is stored and the job records the counts",
		async () => {
			const file = tempPath("result.json");
			await writeFile(
				file,
				JSON.stringify({
					name: "Export name",
					messages: [
						{
							id: 1,
							type: "message",
							date_unixtime: "1735689600",
							text: "see https://acme.dev",
						},
						{ id: 2, type: "service", date_unixtime: "1735689600" },
					],
				})
			);
			const fake = fakeDeps();

			const result = await runIngest(fake.deps, {
				source: "telegram",
				file,
				channel: "builders",
			});

			expect(result).toMatchObject({ messages: 1, urls: 1, inserted: 1 });
			expect(fake.counters.connects).toBe(1);
			expect(fake.lines).toContain("telegram: 1 messages");
			const row = fake.RawSource.one({ url: "https://acme.dev" });
			expect(row).toMatchObject({
				kind: "telegram",
				sourceDate: new Date("2025-01-01T00:00:00.000Z"),
			});
			expect(payloadOf(row).channelName).toBe("builders");
			expect(fake.ScrapeJob.all()[0]).toMatchObject({
				status: "done",
				stage: "ingest",
				sourceKind: "telegram",
				extractedCount: 1,
				stats: { ingest: { inserted: 1, upserted: 1 } },
			});
		},
		TEMP_FILE_TIMEOUT_MS
	);

	test("a source that cannot be read fails the job and the error is thrown", async () => {
		const fake = fakeDeps();
		await expect(
			runIngest(fake.deps, {
				source: "telegram",
				file: tempPath("missing.json"),
			})
		).rejects.toThrow();
		const [job] = fake.ScrapeJob.all();
		expect(job?.status).toBe("failed");
		expect((job?.errors as string[])[0]).toContain("missing.json");
		expect(fake.RawSource.docs).toEqual([]);
	});

	test(
		"ingest of a full run keeps the run's job open",
		async () => {
			const file = tempPath("empty.json");
			await writeFile(file, JSON.stringify({ name: "Empty", messages: [] }));
			const fake = fakeDeps();
			fake.ScrapeJob.seed("run1", { status: "running", stats: {}, errors: [] });

			await runIngest(fake.deps, { source: "telegram", file, jobId: "run1" });

			const job = fake.ScrapeJob.get("run1");
			expect(job).toMatchObject({ status: "running", stage: "ingest" });
			expect(job.completedAt).toBeUndefined();
		},
		TEMP_FILE_TIMEOUT_MS
	);
});
