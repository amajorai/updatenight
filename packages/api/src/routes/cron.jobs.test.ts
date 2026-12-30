import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { fakeQuery } from "@updatenight/db/testing/fake-query";
import { cronPost } from "../../test-fixtures/cron-requests.ts";

// The ingest and embedding jobs behind the cron credential. The scraper, the
// database and the embedder are stubbed: nothing leaves the process.
const SECRET = "cron-jobs-fixture-credential";

let steps: string[] = [];
let failure: Error | null = null;

const ingestGithubStars = mock(() => {
	steps.push("ingest");
	return failure
		? Promise.reject(failure)
		: Promise.resolve({ messages: 3, inserted: 2 });
});
const claimAndRun = mock((kind: string) => {
	steps.push(`import ${kind}`);
	return Promise.resolve("job-1");
});
const ingestTelegramPosts = mock((_days: number) =>
	failure ? Promise.reject(failure) : Promise.resolve(4)
);
const ingestAllDiscordChannels = mock(() =>
	failure ? Promise.reject(failure) : Promise.resolve()
);

interface StoredEntry {
	_id: { toString(): string };
	kind: string;
	name: string;
}
let publishedEntries: StoredEntry[] = [];
let embeddedIds = new Set<string>();
let entryQueries: Record<string, unknown>[] = [];
const Entry = {
	find: (query: Record<string, unknown>) => {
		entryQueries.push(query);
		return fakeQuery(() => publishedEntries);
	},
};
let failingEmbeds = new Set<string>();
const embedEntry = mock((entry: { _id: string }) =>
	failingEmbeds.has(entry._id)
		? Promise.reject(new Error(`embedding refused for ${entry._id}`))
		: Promise.resolve()
);

mock.module("@updatenight/scraper", () => ({
	claimAndRun,
	ingestAllDiscordChannels,
	ingestGithubStars,
	ingestTelegramPosts,
}));
mock.module("@updatenight/db", () => ({
	connectMongo: () => Promise.resolve(),
	embeddedEntryIds: () => Promise.resolve(embeddedIds),
	Entry,
}));
mock.module("@updatenight/ai", () => ({ embedEntry }));

const { cron } = await import("./cron.ts");

const originalSecret = savedEnv("CRON_SECRET");
const originalError = console.error;

beforeEach(() => {
	process.env.CRON_SECRET = SECRET;
	console.error = () => undefined;
	steps = [];
	failure = null;
	publishedEntries = [];
	embeddedIds = new Set();
	entryQueries = [];
	failingEmbeds = new Set();
	for (const fn of [
		claimAndRun,
		ingestGithubStars,
		ingestTelegramPosts,
		ingestAllDiscordChannels,
		embedEntry,
	]) {
		fn.mockClear();
	}
});

afterAll(() => {
	console.error = originalError;
	originalSecret.restore();
});

function run(path: string, secret: string | null = SECRET) {
	return cronPost(cron, path, secret);
}

describe("every cron job", () => {
	it("runs nothing without the exact credential", async () => {
		for (const path of [
			"/github-stars",
			"/telegram",
			"/discord",
			"/embed-backfill",
		]) {
			expect((await run(path, null)).status).toBe(401);
			expect((await run(path, `${SECRET}x`)).status).toBe(401);
		}
		expect(ingestGithubStars).not.toHaveBeenCalled();
		expect(claimAndRun).not.toHaveBeenCalled();
		expect(ingestTelegramPosts).not.toHaveBeenCalled();
		expect(ingestAllDiscordChannels).not.toHaveBeenCalled();
		expect(embedEntry).not.toHaveBeenCalled();
	});
});

describe("GitHub stars job", () => {
	it("stores the new stars, then starts the import of what waits", async () => {
		const response = await run("/github-stars");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			jobId: "job-1",
			total: 3,
			newUrls: 2,
		});
		expect(steps).toEqual(["ingest", "import github"]);
	});

	it("answers 500 with the reason and starts no import when the read fails", async () => {
		failure = new Error("rate limited");
		const response = await run("/github-stars");

		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({ error: "rate limited" });
		expect(claimAndRun).not.toHaveBeenCalled();
	});
});

describe("chat ingest jobs", () => {
	it("reads the Telegram posts of the last seven days", async () => {
		const response = await run("/telegram");

		expect(await response.json()).toEqual({ ingested: 4 });
		expect(ingestTelegramPosts).toHaveBeenCalledTimes(1);
		expect(ingestTelegramPosts.mock.calls[0]?.[0]).toBe(7);
	});

	it("reads every Discord channel", async () => {
		const response = await run("/discord");

		expect(await response.json()).toEqual({ ok: true });
		expect(ingestAllDiscordChannels).toHaveBeenCalledTimes(1);
	});

	it("answers 500 with the reason when an ingest fails", async () => {
		failure = new Error("bot token rejected");
		for (const path of ["/telegram", "/discord"]) {
			const response = await run(path);
			expect(response.status).toBe(500);
			expect(await response.json()).toEqual({ error: "bot token rejected" });
		}
	});
});

describe("embedding backfill job", () => {
	function entry(id: string): StoredEntry {
		return { _id: { toString: () => id }, kind: "tool", name: `Entry ${id}` };
	}

	it("embeds only published entries that have no vectors yet", async () => {
		publishedEntries = [entry("a"), entry("b"), entry("c")];
		embeddedIds = new Set(["b"]);
		const response = await run("/embed-backfill");

		expect(await response.json()).toEqual({
			total: 2,
			embedded: 2,
			failed: 0,
			lastError: null,
		});
		expect(entryQueries).toEqual([{ status: "published" }]);
		expect(embedEntry.mock.calls.map(([call]) => call._id)).toEqual(["a", "c"]);
	});

	it("goes on after a failed entry and reports the count and the last error", async () => {
		publishedEntries = [entry("a"), entry("b"), entry("c")];
		failingEmbeds = new Set(["a", "c"]);
		const response = await run("/embed-backfill");

		expect(await response.json()).toEqual({
			total: 3,
			embedded: 1,
			failed: 2,
			lastError: "embedding refused for c",
		});
		expect(embedEntry).toHaveBeenCalledTimes(3);
	});

	it("does nothing when every entry has vectors", async () => {
		publishedEntries = [entry("a")];
		embeddedIds = new Set(["a"]);
		const response = await run("/embed-backfill");

		expect(await response.json()).toEqual({
			total: 0,
			embedded: 0,
			failed: 0,
			lastError: null,
		});
		expect(embedEntry).not.toHaveBeenCalled();
	});
});
