import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import { FakeScrapeJobModel } from "../testing/fake-scrape-job-model.ts";
import { fakePipelineDeps } from "../testing/pipeline-deps.ts";
import { MAX_ATTEMPTS, type PipelineModels } from "./deps.ts";
import {
	BULK_FILTER,
	bulkRowFilter,
	pipelineCounts,
	recordFailure,
	startStageJob,
	WAITING_TRIAGE,
	waitingFor,
} from "./job.ts";
import { GITHUB_STARS_CHANNEL } from "./shares.ts";

type Doc = Record<string, unknown>;

const depsWith = (models: Partial<PipelineModels>) =>
	fakePipelineDeps({ models }).deps;

afterEach(() => {
	setSystemTime();
});

describe("which RawSource rows the bulk pipeline owns", () => {
	test("chat, feed, reference and trending kinds by kind, GitHub rows only from the stars source", () => {
		expect(BULK_FILTER).toEqual({
			$or: [
				{
					kind: {
						$in: ["discord", "telegram", "feed", "reference", "trending"],
					},
				},
				{ kind: "github", "rawPayload.channelName": GITHUB_STARS_CHANNEL },
			],
			mergedInto: { $exists: false },
		});
		expect(bulkRowFilter(["discord"])).toEqual({
			$or: [{ kind: { $in: ["discord"] } }],
			mergedInto: { $exists: false },
		});
		expect(bulkRowFilter(["github"]).$or).toEqual([
			{ kind: "github", "rawPayload.channelName": GITHUB_STARS_CHANNEL },
		]);
	});

	test("no kinds matches nothing instead of everything", () => {
		expect(bulkRowFilter([]).$or).toEqual([{ kind: { $in: [] } }]);
	});

	test("waiting rows exclude failed ones and keep the ownership filter", () => {
		expect(WAITING_TRIAGE).toMatchObject({
			$or: BULK_FILTER.$or,
			triage: { $exists: false },
			failed: { $ne: true },
		});
		expect(waitingFor("news")).toMatchObject({
			$or: BULK_FILTER.$or,
			"triage.type": "news",
			processed: false,
			failed: { $ne: true },
		});
	});
});

describe("pipeline counts", () => {
	test("asks one count per figure, each inside the bulk rows", async () => {
		const filters: Doc[] = [];
		const RawSource = {
			countDocuments: (filter: Doc) => {
				filters.push(filter);
				return Promise.resolve(filters.length);
			},
		};
		const counts = await pipelineCounts({
			RawSource,
		} as unknown as PipelineModels);
		expect(counts).toEqual({
			ingested: 1,
			triaged: 2,
			catalog: 3,
			news: 4,
			skipped: 5,
			extracted: 6,
			newsWritten: 7,
			failed: 8,
			waitingTriage: 9,
			waitingExtract: 10,
			waitingNews: 11,
		});
		for (const filter of filters) {
			expect(filter.$or).toEqual(BULK_FILTER.$or);
			expect(filter.mergedInto).toEqual({ $exists: false });
		}
		expect(filters[4]).toMatchObject({ "triage.type": "skip" });
		expect(filters[7]).toMatchObject({ failed: true });
		expect(filters[9]).toEqual(waitingFor("catalog"));
	});
});

describe("stage jobs", () => {
	test("a new job runs, saves progress at most every 5 s and finishes done", async () => {
		setSystemTime(new Date("2026-11-30T00:00:00.000Z"));
		const ScrapeJob = new FakeScrapeJobModel();
		const job = await startStageJob(
			depsWith({ ScrapeJob }),
			"extract",
			"bulk",
			12
		);
		expect(job.id).toBe("job1");
		expect(ScrapeJob.saves).toHaveLength(1);
		expect(ScrapeJob.saves[0]).toMatchObject({
			status: "running",
			stage: "extract",
			sourceKind: "bulk",
			inputSize: 12,
		});

		await job.progress({ written: 2, linked: 1 });
		expect(ScrapeJob.saves).toHaveLength(2);
		expect(ScrapeJob.saves[1]).toMatchObject({
			stats: { extract: { written: 2, linked: 1 } },
			extractedCount: 3,
		});

		setSystemTime(new Date("2026-11-30T00:00:04.999Z"));
		await job.progress({ written: 3, linked: 1 });
		expect(ScrapeJob.saves).toHaveLength(2);

		setSystemTime(new Date("2026-11-30T00:00:05.000Z"));
		await job.progress({ written: 4, linked: 1, triaged: 2, upserted: 3 });
		expect(ScrapeJob.saves).toHaveLength(3);
		expect(ScrapeJob.saves[2]?.extractedCount).toBe(10);

		setSystemTime(new Date("2026-11-30T00:00:06.000Z"));
		await job.finish();
		const last = ScrapeJob.saves.at(-1);
		expect(last).toMatchObject({ status: "done", extractedCount: 10 });
		expect(last?.completedAt).toEqual(new Date("2026-11-30T00:00:06.000Z"));
	});

	test("a failed new job keeps the last 50 errors and the retry time", async () => {
		const ScrapeJob = new FakeScrapeJobModel();
		const job = await startStageJob(
			depsWith({ ScrapeJob }),
			"triage",
			"bulk",
			1
		);
		const doc = ScrapeJob.docs.get(job.id) as Doc;
		doc.errors = Array.from({ length: 50 }, (_, index) => `old ${index}`);
		const retryAt = new Date("2030-01-01T00:00:00Z");
		await job.fail(new Error("limit reached"), retryAt);
		const last = ScrapeJob.saves.at(-1) as Doc;
		expect(last.status).toBe("failed");
		expect(last.retryAt).toEqual(retryAt);
		const errors = last.errors as string[];
		expect(errors).toHaveLength(50);
		expect(errors[0]).toBe("old 1");
		expect(errors.at(-1)).toBe("limit reached");

		await job.fail("plain text");
		expect((ScrapeJob.saves.at(-1)?.errors as string[]).at(-1)).toBe(
			"plain text"
		);
	});

	test("an existing job of a full run keeps its status and merges stage stats", async () => {
		const ScrapeJob = new FakeScrapeJobModel();
		ScrapeJob.seed("run1", {
			status: "queued",
			stage: "ingest",
			stats: { ingest: { inserted: 4 } },
			errors: [],
		});
		const job = await startStageJob(
			depsWith({ ScrapeJob }),
			"news",
			"bulk",
			3,
			"run1"
		);
		expect(job.id).toBe("run1");
		await job.progress({ written: 2 });
		await job.finish();
		await job.fail(new Error("one row broke"));
		const last = ScrapeJob.saves.at(-1) as Doc;
		expect(last.status).toBe("running");
		expect(last.stage).toBe("news");
		expect(last.completedAt).toBeUndefined();
		expect(last.stats).toEqual({
			ingest: { inserted: 4 },
			news: { written: 2 },
		});
		expect(last.errors).toEqual(["one row broke"]);
	});

	test("an unknown job id is an error", async () => {
		await expect(
			startStageJob(
				depsWith({ ScrapeJob: new FakeScrapeJobModel() }),
				"news",
				"bulk",
				0,
				"missing"
			)
		).rejects.toThrow("Scrape job missing not found");
	});
});

describe("row failures", () => {
	test("counts attempts and gives up at the limit", async () => {
		const updates: Array<{ filter: Doc; update: Doc }> = [];
		const RawSource = {
			updateOne: (filter: Doc, update: Doc) => {
				updates.push({ filter, update });
				return Promise.resolve();
			},
		};
		const deps = depsWith({ RawSource });
		expect(await recordFailure(deps, { _id: "row1" }, "timeout")).toBe(false);
		expect(updates[0]).toEqual({
			filter: { _id: "row1" },
			update: { $set: { attempts: 1, lastError: "timeout", failed: false } },
		});
		expect(
			await recordFailure(
				deps,
				{ _id: "row1", attempts: MAX_ATTEMPTS - 1 },
				"again"
			)
		).toBe(true);
		expect(updates[1]?.update).toEqual({
			$set: { attempts: MAX_ATTEMPTS, lastError: "again", failed: true },
		});
	});

	test("a row that gives up on a cause of the item is skipped with the reason", async () => {
		const updates: Doc[] = [];
		const RawSource = {
			updateOne: (_filter: Doc, update: Doc) => {
				updates.push(update);
				return Promise.resolve();
			},
		};
		const deps = depsWith({ RawSource });
		const error =
			"extract: page unreadable and no shared context (Component page returned HTTP 403)";
		// Not yet the last try: counted, not skipped.
		expect(await recordFailure(deps, { _id: "row1" }, error)).toBe(false);
		expect(updates[0]).toEqual({
			$set: { attempts: 1, lastError: error, failed: false },
		});
		expect(
			await recordFailure(
				deps,
				{ _id: "row1", attempts: MAX_ATTEMPTS - 1 },
				error
			)
		).toBe(true);
		expect(updates[1]).toEqual({
			$set: {
				attempts: MAX_ATTEMPTS,
				lastError: error,
				failed: false,
				processed: true,
				"triage.type": "skip",
				"triage.skipReason": `page unreadable and nothing was shared about it (gave up after ${MAX_ATTEMPTS} tries)`,
			},
		});
	});
});
