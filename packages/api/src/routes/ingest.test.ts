import { beforeEach, describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

// Admin link ingest. The database and the scraper are stubbed, and the real
// role guard runs in front of the routes.
let knownUrls = new Set<string>();
let upserts: { filter: { kind: string; url: string }; update: unknown }[] = [];
let createdSources: Record<string, unknown>[] = [];
let jobs: Record<string, unknown>[] = [];

const ScrapeJob = {
	create: (fields: Record<string, unknown>) => {
		jobs.push(fields);
		// Like an ObjectId: a string in JSON and through toString.
		const id = `job-${jobs.length}`;
		return Promise.resolve({
			...fields,
			_id: { toJSON: () => id, toString: () => id },
		});
	},
};
const RawSource = {
	create: (fields: Record<string, unknown>) => {
		createdSources.push(fields);
		return Promise.resolve(fields);
	},
	findOneAndUpdate: (
		filter: { kind: string; url: string },
		update: unknown
	) => {
		upserts.push({ filter, update });
		const updatedExisting = knownUrls.has(filter.url);
		knownUrls.add(filter.url);
		return Promise.resolve({ lastErrorObject: { updatedExisting } });
	},
};
const runJob = mock((_jobId: string) => Promise.resolve());

mock.module("@updatenight/db", () => ({ RawSource, ScrapeJob }));
mock.module("@updatenight/scraper", () => ({ runJob }));

const { ingest } = await import("./ingest.ts");

let currentUser: AppEnv["Variables"]["user"] = null;
const app = new Hono<AppEnv>();
app.use("*", async (c, next) => {
	c.set("user", currentUser);
	await next();
});
app.route("/ingest", ingest);

beforeEach(() => {
	currentUser = { id: "admin-1", role: "admin" } as AppEnv["Variables"]["user"];
	knownUrls = new Set();
	upserts = [];
	createdSources = [];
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
		expect(upserts).toEqual([]);
		expect(createdSources).toEqual([]);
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
		knownUrls.add("https://known.example/tool");
		const text = [
			"Try https://a.example/x and http://b.example/y.",
			"Again https://a.example/x, also https://known.example/tool",
			'<a href="https://c.example/z">c</a> ftp://skip.example mailto:x@y.z',
		].join("\n");
		const response = await post("/bulk", { text });

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			jobId: "job-1",
			urlCount: 4,
			newCount: 3,
			skipped: 1,
		});
		expect(upserts.map((call) => call.filter.url)).toEqual([
			"https://a.example/x",
			"http://b.example/y",
			"https://known.example/tool",
			"https://c.example/z",
		]);
		// An existing row is never overwritten.
		for (const { update } of upserts) {
			expect(Object.keys(update as object)).toEqual(["$setOnInsert"]);
		}
		expect(jobs[0]).toMatchObject({
			inputSize: 4,
			sourceKind: "text-paste",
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

		expect(await response.json()).toEqual({
			jobId: "job-1",
			urlCount: 0,
			newCount: 0,
			skipped: 0,
		});
		expect(upserts).toEqual([]);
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
	it("queues one source under a new job", async () => {
		const response = await post("/url", { url: "https://a.example/tool" });

		expect(await response.json()).toEqual({
			jobId: "job-1",
			url: "https://a.example/tool",
		});
		expect(jobs[0]).toMatchObject({ inputSize: 1, sourceKind: "url" });
		expect(createdSources).toEqual([
			{
				kind: "url",
				processed: false,
				ref: "job-1",
				url: "https://a.example/tool",
			},
		]);
	});

	it("refuses a value that is not a URL before any write", async () => {
		expect((await post("/url", { url: "not a url" })).status).toBe(400);
		expect((await post("/url", {})).status).toBe(400);
		expect(jobs).toEqual([]);
		expect(createdSources).toEqual([]);
	});
});
