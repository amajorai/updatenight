import { describe, expect, test } from "bun:test";
import {
	claimImportJob,
	claimJob,
	isJobAlive,
	nextRunAt,
	OLD_JOB_MS,
	RETRY_RUN_MS,
	SILENT_JOB_MS,
	withSignOfLife,
} from "./job-life.ts";
import { FakeClaimJobs } from "./testing/fake-claim-jobs.ts";

const NOW = new Date("2026-12-30T12:00:00Z");
const before = (ms: number) => new Date(NOW.getTime() - ms);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("whether a job still runs", () => {
	test("a job with a sign of life runs until it stays silent", () => {
		const job = { status: "running", createdAt: before(20 * OLD_JOB_MS) };
		expect(isJobAlive({ ...job, aliveAt: before(60_000) }, NOW)).toBe(true);
		expect(isJobAlive({ ...job, aliveAt: before(SILENT_JOB_MS) }, NOW)).toBe(
			true
		);
		expect(
			isJobAlive({ ...job, aliveAt: before(SILENT_JOB_MS + 1) }, NOW)
		).toBe(false);
	});

	test("a job without one keeps the three hour rule", () => {
		const status = "queued";
		expect(isJobAlive({ status, createdAt: before(OLD_JOB_MS) }, NOW)).toBe(
			true
		);
		expect(isJobAlive({ status, createdAt: before(OLD_JOB_MS + 1) }, NOW)).toBe(
			false
		);
	});

	test("a finished, missing or unknown job does not run", () => {
		for (const status of ["done", "failed", undefined]) {
			expect(isJobAlive({ status, aliveAt: NOW }, NOW)).toBe(false);
		}
		expect(isJobAlive(null, NOW)).toBe(false);
	});
});

describe("when the next run is due", () => {
	const HOUR = 60 * 60 * 1000;
	const createdAt = before(20 * 60_000);
	const after = (ms: number) => new Date(createdAt.getTime() + ms);

	test("a run that ended well or still works keeps the interval", () => {
		for (const last of [
			{ createdAt, status: "done" },
			{ aliveAt: NOW, createdAt, status: "running" },
		]) {
			expect(nextRunAt(last, 24, NOW)).toEqual(after(24 * HOUR));
		}
		expect(nextRunAt(null, 24, NOW).getTime()).toBeLessThan(NOW.getTime());
	});

	test("a run that failed or was cut off is tried again after an hour", () => {
		const silent = before(SILENT_JOB_MS + 1);
		for (const last of [
			{ createdAt, status: "failed" },
			{ aliveAt: silent, createdAt, status: "running" },
		]) {
			expect(nextRunAt(last, 24, NOW)).toEqual(after(RETRY_RUN_MS));
		}
	});

	test("an AI limit moves the next try, never past the interval", () => {
		const last = { createdAt, status: "failed" };
		const at = (ms: number) =>
			nextRunAt({ ...last, retryAt: after(ms) }, 24, NOW);
		expect(at(5 * HOUR)).toEqual(after(5 * HOUR));
		expect(at(60_000)).toEqual(after(RETRY_RUN_MS));
		expect(at(100 * HOUR)).toEqual(after(24 * HOUR));
	});
});

describe("one running job a claim", () => {
	test("two starts in the same instant share one job", async () => {
		const jobs = new FakeClaimJobs();
		const [first, second] = await Promise.all([
			claimImportJob(jobs, "discord", 3),
			claimImportJob(jobs, "discord", 3),
		]);

		expect(jobs.docs).toHaveLength(1);
		expect(first.jobId).toBe(second.jobId);
		expect([first.started, second.started].sort()).toEqual([false, true]);
		expect(jobs.docs[0]).toMatchObject({
			claim: "import:discord",
			inputSize: 3,
			sourceKind: "discord",
			status: "queued",
		});
		expect(jobs.docs[0]?.aliveAt).toBeInstanceOf(Date);
	});

	test("a finished job gives its claim up and keeps its outcome", async () => {
		const jobs = new FakeClaimJobs();
		const old = jobs.seed({ claim: "x", status: "done" });

		const next = await claimJob(jobs, "x", { status: "queued" });

		expect(next.started).toBe(true);
		expect(old).toMatchObject({ errors: [], status: "done" });
		expect(old.claim).toBeUndefined();
	});

	test("a job that stopped with its process is closed and replaced", async () => {
		const jobs = new FakeClaimJobs();
		const dead = jobs.seed({
			aliveAt: before(SILENT_JOB_MS + 1),
			claim: "x",
			status: "running",
		});

		const next = await claimJob(
			jobs,
			"x",
			{ status: "queued" },
			{ now: () => NOW }
		);

		expect(next.started).toBe(true);
		expect(dead).toMatchObject({
			completedAt: NOW,
			errors: ["Stopped without finishing (the process ended)"],
			status: "failed",
		});
	});

	test("other errors of the database are thrown", async () => {
		const jobs = new FakeClaimJobs();
		jobs.create = () => Promise.reject(new Error("no connection"));
		await expect(claimJob(jobs, "x", {})).rejects.toThrow("no connection");
	});
});

describe("the sign of life", () => {
	test("is written while the work lasts and ends with it", async () => {
		const jobs = new FakeClaimJobs();
		const job = jobs.seed({ aliveAt: before(0), status: "running" });

		const result = await withSignOfLife(
			jobs,
			String(job._id),
			async () => {
				await pause(60);
				return "worked";
			},
			5
		);

		expect(result).toBe("worked");
		expect(job.aliveAt).not.toEqual(NOW);
		const last = job.aliveAt;
		await pause(30);
		expect(job.aliveAt).toBe(last);
	});

	test("ends when the work fails, and a failed write does not stop the work", async () => {
		let writes = 0;
		const jobs = {
			updateOne: () => {
				writes++;
				return Promise.reject(new Error("no connection"));
			},
		};
		const work = withSignOfLife(
			jobs,
			"job1",
			async () => {
				await pause(60);
				throw new Error("feed gone");
			},
			5
		);

		await expect(work).rejects.toThrow("feed gone");
		expect(writes).toBeGreaterThan(0);
		const last = writes;
		await pause(30);
		expect(writes).toBe(last);
	});

	test("does not touch a job that is over", async () => {
		const jobs = new FakeClaimJobs();
		const job = jobs.seed({ aliveAt: NOW, status: "failed" });
		await withSignOfLife(jobs, String(job._id), () => pause(30), 5);
		expect(job.aliveAt).toBe(NOW);
	});
});
