import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { cronPost } from "../../test-fixtures/cron-requests.ts";

// The automatic scrape behind the cron credential and the admin routes. The
// scraper and the database are stubbed: nothing leaves the process.
const SECRET = "cron-auto-scrape-fixture-credential";

class AutoRunBusyError extends Error {
	readonly jobId?: string;

	constructor(jobId?: string) {
		super(`An automatic scrape is already running (job ${jobId})`);
		this.jobId = jobId;
	}
}

let outcome: "ok" | "busy" | "broken" = "ok";
const startAutoScrape = mock((_trigger: string) => {
	if (outcome === "busy") {
		return Promise.reject(new AutoRunBusyError("job-running"));
	}
	if (outcome === "broken") {
		return Promise.reject(
			new Error("AUTO_SCRAPE_INTERVAL_HOURS must be a whole number")
		);
	}
	return Promise.resolve({ jobId: "job-new", done: Promise.resolve() });
});
const STATUS = {
	ai: { backend: "opencode", ready: true },
	runs: [],
	candidates: [],
};
const autoScrapeStatus = mock((_models: unknown) => Promise.resolve(STATUS));

mock.module("@updatenight/scraper", () => ({
	AutoRunBusyError,
	autoScrapeStatus,
	startAutoScrape,
}));
mock.module("@updatenight/db", () => ({
	connectMongo: () => Promise.resolve(),
	ScrapeJob: { name: "ScrapeJob" },
	TrendingCandidate: { name: "TrendingCandidate" },
}));

const { cron } = await import("./cron.ts");
const { adminAutoScrape } = await import("./admin-auto-scrape.ts");

const originalSecret = savedEnv("CRON_SECRET");

beforeEach(() => {
	process.env.CRON_SECRET = SECRET;
	outcome = "ok";
	startAutoScrape.mockClear();
	autoScrapeStatus.mockClear();
});

afterAll(() => {
	originalSecret.restore();
});

describe("cron auto scrape", () => {
	it("starts nothing without the exact credential", async () => {
		expect((await cronPost(cron, "/auto-scrape")).status).toBe(401);
		expect((await cronPost(cron, "/auto-scrape", "wrong")).status).toBe(401);
		expect(startAutoScrape).not.toHaveBeenCalled();
	});

	it("starts a scheduled run and answers its job", async () => {
		const response = await cronPost(cron, "/auto-scrape", SECRET);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ jobId: "job-new" });
		expect(startAutoScrape).toHaveBeenCalledWith("schedule");
	});

	it("answers 409 with the running job when a run is going", async () => {
		outcome = "busy";
		const response = await cronPost(cron, "/auto-scrape", SECRET);
		expect(response.status).toBe(409);
		expect((await response.json()).jobId).toBe("job-running");
	});
});

describe("admin auto scrape", () => {
	it("answers the status built from the database models", async () => {
		const response = await adminAutoScrape.request("/scrape/auto");
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(STATUS);
		expect(autoScrapeStatus).toHaveBeenCalledWith({
			ScrapeJob: { name: "ScrapeJob" },
			TrendingCandidate: { name: "TrendingCandidate" },
		});
	});

	it("starts a run from the admin page", async () => {
		const response = await adminAutoScrape.request("/scrape/auto/run", {
			method: "POST",
		});
		expect(await response.json()).toEqual({ jobId: "job-new" });
		expect(startAutoScrape).toHaveBeenCalledWith("admin");
	});

	it("says why a run did not start", async () => {
		outcome = "busy";
		const busy = await adminAutoScrape.request("/scrape/auto/run", {
			method: "POST",
		});
		expect(busy.status).toBe(409);
		outcome = "broken";
		const broken = await adminAutoScrape.request("/scrape/auto/run", {
			method: "POST",
		});
		expect(broken.status).toBe(500);
		expect((await broken.json()).error).toContain("AUTO_SCRAPE_INTERVAL_HOURS");
	});
});
