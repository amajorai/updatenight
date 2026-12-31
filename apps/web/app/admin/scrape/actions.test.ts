import { beforeEach, describe, expect, it, mock } from "bun:test";
import { ApiError } from "@/src/lib/api-error";
import { fakeServerFetch } from "@/src/testing/fake-server-fetch";

const api = fakeServerFetch();
mock.module("@/src/lib/server-api", () => ({ serverFetch: api.serverFetch }));

const {
	importComponentLibrary,
	importGithubStars,
	purgeRawSources,
	runAutoScrapeNow,
	runImageBackfill,
	submitTextPaste,
	triggerGithubScrape,
} = await import("./actions.ts");

const REASON = "Use a public HTTPS address.";
const writes: [string, () => Promise<unknown>][] = [
	[
		"component library",
		() =>
			importComponentLibrary({
				componentsUrl: "https://ui.example.test/components",
				name: "Example",
			}),
	],
	["import", () => importGithubStars(10)],
	["Scrape all", () => triggerGithubScrape()],
	["purge", () => purgeRawSources("github", "true")],
	["automatic scrape", () => runAutoScrapeNow()],
	["image backfill", () => runImageBackfill(5)],
	["text paste", () => submitTextPaste("https://example.test")],
];

beforeEach(() => api.reset());

describe("scrape writes", () => {
	// A thrown error would lose its words between the server and the page.
	it.each(writes)("report why the API refused: %s", async (_name, write) => {
		api.respond = (path) => new ApiError(400, path, { error: REASON });
		expect(await write()).toEqual({ error: REASON, ok: false });
	});

	it("hand on the job they started", async () => {
		api.respond = () => ({ jobId: "job-1", newUrls: 2, total: 3 });
		expect(await triggerGithubScrape()).toEqual({
			jobId: "job-1",
			newUrls: 2,
			ok: true,
			total: 3,
		});
	});
});
