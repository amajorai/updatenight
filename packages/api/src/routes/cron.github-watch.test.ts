import { afterAll, beforeEach, expect, mock, test } from "bun:test";

const runGithubWatchJob = mock(async (_options: { limit?: number }) => ({
	changed: 1,
	checked: 3,
	errors: 0,
	librariesResynced: 1,
	reachable: 2,
	unavailable: 1,
	unavailableRepos: ["acme/gone (tool gone): HTTP 404"],
}));

mock.module("@updatenight/scraper", () => ({
	MAX_GITHUB_WATCH_LIMIT: 200,
	runGithubWatchJob,
}));

const { cron } = await import("./cron.ts");

const originalSecret = process.env.CRON_SECRET;
const originalSwitch = process.env.GITHUB_WATCH_ENABLED;
const SECRET = "cron-github-watch-fixture";

beforeEach(() => {
	process.env.CRON_SECRET = SECRET;
	delete process.env.GITHUB_WATCH_ENABLED;
	runGithubWatchJob.mockClear();
});

afterAll(() => {
	for (const [key, value] of [
		["CRON_SECRET", originalSecret],
		["GITHUB_WATCH_ENABLED", originalSwitch],
	] as const) {
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	}
});

const call = (path: string, secret?: string) =>
	cron.request(path, {
		method: "POST",
		headers: secret ? { "x-cron-secret": secret } : {},
	});

test("the GitHub watch route keeps the shared cron credential", async () => {
	process.env.GITHUB_WATCH_ENABLED = "true";
	expect((await call("/github-watch")).status).toBe(401);
	expect((await call("/github-watch", "wrong-github-watch-key!")).status).toBe(
		401
	);
	expect(runGithubWatchJob).not.toHaveBeenCalled();
});

test("the GitHub watch is off until GITHUB_WATCH_ENABLED is true", async () => {
	const response = await call("/github-watch", SECRET);

	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({
		ok: false,
		skipped: "GITHUB_WATCH_ENABLED is off",
	});
	expect(runGithubWatchJob).not.toHaveBeenCalled();
});

test("an enabled GitHub watch runs once with a capped limit", async () => {
	process.env.GITHUB_WATCH_ENABLED = "true";
	const response = await call("/github-watch?limit=5000", SECRET);

	expect(response.status).toBe(200);
	expect(runGithubWatchJob).toHaveBeenCalledWith({ limit: 200 });
	expect(await response.json()).toEqual({
		ok: true,
		changed: 1,
		checked: 3,
		errors: 0,
		librariesResynced: 1,
		reachable: 2,
		unavailable: 1,
	});
});
