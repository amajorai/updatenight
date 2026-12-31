import { beforeEach, describe, expect, it, mock } from "bun:test";
import { appWithViewer } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// Admin link ingest. The database and the scraper are stubbed, and the real
// role guard runs in front of the routes.
interface SourceRow {
	_id: string;
	kind: string;
	processed: boolean;
	ref: string;
	url: string;
}
let sources: SourceRow[] = [];
let liveJobs = new Set<string>();
let jobs: Record<string, unknown>[] = [];

const answers = <T>(rows: T[]) => ({
	select: () => ({ lean: () => Promise.resolve(rows) }),
});
const ScrapeJob = {
	base: { isValidObjectId: () => true },
	create: (fields: Record<string, unknown>) => {
		jobs.push(fields);
		return Promise.resolve({ ...fields, _id: `job-${jobs.length}` });
	},
	find: (filter: { _id: { $in: string[] } }) =>
		answers(filter._id.$in.map((_id) => ({ _id }))),
};
const RawSource = {
	find: (filter: { url: { $in: string[] } }) =>
		answers(sources.filter((row) => filter.url.$in.includes(row.url))),
	findOneAndUpdate: (
		filter: { kind: string; url: string },
		update: { $setOnInsert: Omit<SourceRow, "_id"> }
	) => {
		const known = sources.find(
			(row) => row.kind === filter.kind && row.url === filter.url
		);
		if (!known) {
			sources.push({
				...update.$setOnInsert,
				_id: `source-${sources.length + 1}`,
			});
		}
		return Promise.resolve(known ?? null);
	},
	updateOne: (filter: { _id: string }, update: { $set: { ref: string } }) => {
		const row = sources.find((source) => source._id === filter._id);
		Object.assign(row ?? {}, update.$set);
		return Promise.resolve({ modifiedCount: row ? 1 : 0 });
	},
};
/** A link that an earlier import left in the store. */
function stored(url: string, fields: Partial<SourceRow> = {}) {
	sources.push({
		_id: `source-${sources.length + 1}`,
		kind: "manual",
		processed: true,
		ref: "old-job",
		url,
		...fields,
	});
}
const runJob = mock((_jobId: string) => Promise.resolve());

mock.module("@updatenight/db", () => ({ RawSource, ScrapeJob }));
mock.module("@updatenight/scraper", () => ({
	isJobAlive: (job: { _id: string }) => liveJobs.has(job._id),
	runJob,
}));

const { ingest } = await import("./ingest.ts");

let currentUser: AppEnv["Variables"]["user"] = null;
const app = appWithViewer("/ingest", ingest, () => currentUser);

beforeEach(() => {
	currentUser = { id: "admin-1", role: "admin" } as AppEnv["Variables"]["user"];
	sources = [];
	liveJobs = new Set();
	jobs = [];
	runJob.mockClear();
});

function post(path: string, body: unknown) {
	return app.request(`/ingest${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

describe("ingest access", () => {
	it("is for admins only, before any write", async () => {
		currentUser = null;
		expect((await post("/bulk", { text: "https://a.example" })).status).toBe(
			401
		);
		for (const role of ["user", "editor", "owner"]) {
			currentUser = { id: "u", role } as AppEnv["Variables"]["user"];
			expect((await post("/url", { url: "https://a.example" })).status).toBe(
				403
			);
		}
		expect(jobs).toEqual([]);
		expect(sources).toEqual([]);
	});

	it("refuses a cookie request from a foreign origin", async () => {
		const response = await app.request("/ingest/bulk", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Cookie: "session=1",
				Origin: "https://evil.example",
			},
			body: JSON.stringify({ text: "https://a.example" }),
		});

		expect(response.status).toBe(403);
		expect(jobs).toEqual([]);
	});
});

describe("bulk paste", () => {
	it("takes each web link from the text once, without the punctuation after it, and counts only the new ones", async () => {
		stored("https://known.example/tool");
		const text = [
			"Try https://a.example/x and http://b.example/y.",
			"Again (https://a.example/x), also https://known.example/tool",
			'<a href="https://c.example/z">c</a> ftp://skip.example mailto:x@y.z',
		].join("\n");
		const response = await post("/bulk", { text });

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			doneCount: 1,
			jobId: "job-1",
			newCount: 3,
			retryCount: 0,
			skipped: 1,
			urlCount: 4,
			waitingCount: 0,
		});
		// The link that was imported before stays with its own job.
		expect(sources.map((row) => [row.url, row.ref])).toEqual([
			["https://known.example/tool", "old-job"],
			["https://a.example/x", "job-1"],
			["http://b.example/y", "job-1"],
			["https://c.example/z", "job-1"],
		]);
		expect(jobs[0]).toMatchObject({
			inputSize: 4,
			sourceKind: "manual",
			status: "queued",
		});
	});

	it("starts the scrape job of the new job in the background", async () => {
		const started = new Promise<string>((resolve) => {
			runJob.mockImplementationOnce((jobId) => {
				resolve(jobId);
				return Promise.resolve();
			});
		});
		await post("/bulk", { text: "https://a.example" });

		expect(await started).toBe("job-1");
		expect(runJob).toHaveBeenCalledTimes(1);
	});

	it("answers even when the background job fails", async () => {
		const failed = new Promise<void>((resolve) => {
			runJob.mockImplementationOnce(() => {
				resolve();
				return Promise.reject(new Error("boom"));
			});
		});
		const response = await post("/bulk", { text: "https://a.example" });
		await failed;

		expect(response.status).toBe(200);
	});

	it("records an empty job for text without links", async () => {
		const response = await post("/bulk", { text: "no links here" });

		expect(await response.json()).toMatchObject({
			jobId: "job-1",
			newCount: 0,
			skipped: 0,
			urlCount: 0,
		});
		expect(sources).toEqual([]);
	});

	it("refuses empty text and unknown overrides before any write", async () => {
		expect((await post("/bulk", { text: "" })).status).toBe(400);
		expect(
			(await post("/bulk", { text: "https://a.example", kindOverride: "x" }))
				.status
		).toBe(400);
		expect(
			(
				await post("/bulk", {
					text: "https://a.example",
					sectionOverride: "x",
				})
			).status
		).toBe(400);
		expect(jobs).toEqual([]);
	});
});

describe("single link", () => {
	const url = "https://a.example/tool";

	it("queues the link under a new job and starts that job", async () => {
		const started = new Promise<string>((resolve) => {
			runJob.mockImplementationOnce((jobId) => {
				resolve(jobId);
				return Promise.resolve();
			});
		});
		const response = await post("/url", { url });

		expect(await response.json()).toMatchObject({
			jobId: "job-1",
			newCount: 1,
			url,
		});
		expect(await started).toBe("job-1");
		expect(jobs[0]).toMatchObject({ inputSize: 1, sourceKind: "manual" });
		expect(sources).toMatchObject([{ processed: false, ref: "job-1", url }]);
	});

	it("answers a link that was imported before, and keeps it once", async () => {
		stored(url);
		const response = await post("/url", { url });

		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({ newCount: 0, skipped: 1 });
		expect(sources).toHaveLength(1);
	});

	it("takes over a link whose job is over, and leaves one that still runs", async () => {
		stored(url, { processed: false });
		expect(await (await post("/url", { url })).json()).toMatchObject({
			retryCount: 1,
			skipped: 0,
		});
		expect(sources[0]?.ref).toBe("job-1");

		liveJobs.add("job-1");
		expect(await (await post("/url", { url })).json()).toMatchObject({
			retryCount: 0,
			skipped: 1,
		});
		expect(sources[0]?.ref).toBe("job-1");
	});

	it("refuses a value that is not a URL before any write", async () => {
		expect((await post("/url", { url: "not a url" })).status).toBe(400);
		expect((await post("/url", {})).status).toBe(400);
		expect(jobs).toEqual([]);
		expect(sources).toEqual([]);
	});
});
