import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { cronPost } from "../../test-fixtures/cron-requests.ts";

const STATS = {
	errors: 0,
	limited: false,
	read: 3,
	unavailable: 1,
	updated: 2,
};
let failure: Error | undefined;

const runGithubStarsJob = mock((_options: { limit?: number }) =>
	failure ? Promise.reject(failure) : Promise.resolve(STATS)
);
// The other GitHub job on /github-stars: it imports the repositories the
// owner starred, and must never run for a star count call.
const ingestGithubStars = mock(() => Promise.resolve({}));
const claimAndRun = mock(() => Promise.resolve("job-1"));

mock.module("@updatenight/scraper", () => ({
	MAX_GITHUB_STARS_LIMIT: 1000,
	claimAndRun,
	ingestGithubStars,
	runGithubStarsJob,
}));

const { cron } = await import("./cron.ts");

const original = savedEnv("CRON_SECRET");
const SECRET = "cron-star-counts-fixture";

beforeEach(() => {
	process.env.CRON_SECRET = SECRET;
	failure = undefined;
	runGithubStarsJob.mockClear();
	ingestGithubStars.mockClear();
	claimAndRun.mockClear();
});

afterAll(original.restore);

const call = (path: string, secret?: string) => cronPost(cron, path, secret);

test("the star count route keeps the shared cron credential", async () => {
	expect((await call("/github-star-counts")).status).toBe(401);
	expect((await call("/github-star-counts", `${SECRET}x`)).status).toBe(401);
	expect(runGithubStarsJob).not.toHaveBeenCalled();
});

test("a star count run reads the job's default batch and answers its numbers", async () => {
	const response = await call("/github-star-counts", SECRET);

	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ ok: true, ...STATS });
	expect(runGithubStarsJob).toHaveBeenCalledWith({ limit: undefined });
	// It is its own route, not the import of starred repositories.
	expect(ingestGithubStars).not.toHaveBeenCalled();
	expect(claimAndRun).not.toHaveBeenCalled();
});

test("the limit of a star count run is capped", async () => {
	await call("/github-star-counts?limit=25", SECRET);
	await call("/github-star-counts?limit=999999", SECRET);
	await call("/github-star-counts?limit=nope", SECRET);

	expect(runGithubStarsJob.mock.calls.map(([options]) => options)).toEqual([
		{ limit: 25 },
		{ limit: 1000 },
		{ limit: undefined },
	]);
});

test("a failed star count run answers 500 with the reason", async () => {
	failure = new Error("database is away");
	const response = await call("/github-star-counts", SECRET);

	expect(response.status).toBe(500);
	expect(await response.json()).toEqual({ error: "database is away" });
});
