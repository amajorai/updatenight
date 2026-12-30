import { afterEach, describe, expect, test } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { OLD_JOB_MS, SILENT_JOB_MS } from "../job-life.ts";
import { FakeClaimJobs } from "../testing/fake-claim-jobs.ts";
import { AutoRunBusyError, type AutoRunDeps, startAutoScrape } from "./run.ts";

const NOW = new Date("2026-12-30T12:00:00Z");
const before = (ms: number) => new Date(NOW.getTime() - ms);

/** Ends the run in progress: its first database read fails. */
let endRun: () => void = () => undefined;
let running: Promise<void> | undefined;

function setup(...earlier: Doc[]) {
	const ScrapeJob = new FakeClaimJobs();
	for (const job of earlier) {
		ScrapeJob.seed({ sourceKind: "auto", status: "running", ...job });
	}
	const stopped = new Promise<never>((_resolve, reject) => {
		endRun = () => reject(new Error("the run was ended"));
	});
	stopped.catch(() => undefined);
	const deps = {
		candidateModel: {},
		fetchText: () => Promise.reject(new Error("not used")),
		pipeline: {
			connect: () => Promise.resolve(),
			log: () => undefined,
			models: {
				News: { find: () => fakeQuery(() => stopped) },
				RawSource: {
					countDocuments: () => Promise.resolve(0),
					find: () => fakeQuery([]),
				},
				ScrapeJob,
			},
			now: () => NOW,
		},
		settings: { aiLimit: 1, enabled: true, feeds: [], intervalHours: 6 },
	} as unknown as AutoRunDeps;
	return { deps, ScrapeJob };
}

async function start(deps: AutoRunDeps): Promise<string> {
	const { done, jobId } = await startAutoScrape("admin", deps);
	running = done;
	return jobId;
}

async function busyJob(deps: AutoRunDeps): Promise<string | undefined> {
	const error = await start(deps).catch((caught: unknown) => caught);
	expect(error).toBeInstanceOf(AutoRunBusyError);
	return (error as AutoRunBusyError).jobId;
}

afterEach(async () => {
	endRun();
	await running;
	running = undefined;
});

describe("one automatic run at a time", () => {
	test("a run that went silent with its process does not hold up the next", async () => {
		const { deps, ScrapeJob } = setup({
			aliveAt: before(SILENT_JOB_MS + 1),
			claim: "auto",
			createdAt: before(10 * 60_000),
		});

		const jobId = await start(deps);

		expect(ScrapeJob.docs[0]).toMatchObject({
			errors: ["Stopped without finishing (the process ended)"],
			status: "failed",
		});
		expect(ScrapeJob.docs[1]).toMatchObject({
			_id: jobId,
			aliveAt: NOW,
			sourceKind: "auto",
			stats: { trigger: "admin" },
			status: "running",
		});
	});

	test("a long run that still gives signs of life is never cut off", async () => {
		const { deps, ScrapeJob } = setup({
			aliveAt: before(60_000),
			claim: "auto",
			createdAt: before(5 * OLD_JOB_MS),
		});

		expect(await busyJob(deps)).toBe("job1");
		expect(ScrapeJob.docs).toHaveLength(1);
		expect(ScrapeJob.docs[0]?.status).toBe("running");
	});

	test("a run from before the signs of life keeps the three hour rule", async () => {
		const young = setup({ createdAt: before(OLD_JOB_MS - 1) });
		expect(await busyJob(young.deps)).toBe("job1");

		const old = setup({ createdAt: before(OLD_JOB_MS + 1) });
		await start(old.deps);
		expect(old.ScrapeJob.docs.map((job) => job.status)).toEqual([
			"failed",
			"running",
		]);
	});

	test("two starts in the same instant give one run, and its end frees the next", async () => {
		const { deps, ScrapeJob } = setup();
		const answers = await Promise.allSettled([start(deps), start(deps)]);

		expect(answers.map(({ status }) => status).sort()).toEqual([
			"fulfilled",
			"rejected",
		]);
		expect(ScrapeJob.docs).toHaveLength(1);
		// In this process too, the answer names the running job.
		expect(await busyJob(deps)).toBe("job1");

		endRun();
		await running;
		expect(ScrapeJob.docs[0]).toMatchObject({
			errors: ["the run was ended"],
			status: "failed",
		});
		expect(await start(deps)).toBe("job2");
	});
});
