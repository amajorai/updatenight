import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";

// The ingest and embedding jobs behind the cron credential. The scraper, the
// database and the embedder are stubbed: nothing leaves the process.
const SECRET = "cron-jobs-fixture-credential";

interface Candidate {
	rawText: string;
	url: string;
}
let candidates: Candidate[] = [];
let knownUrls = new Set<string>();
let upserts: { filter: Record<string, unknown>; update: unknown }[] = [];
let savedJobs: { inputSize: number }[] = [];
let failure: Error | null = null;

const discoverGitHubStars = mock(() =>
	failure ? Promise.reject(failure) : Promise.resolve(candidates)
);
const ingestTelegramPosts = mock((_days: number) =>
	failure ? Promise.reject(failure) : Promise.resolve(4)
);
const ingestAllDiscordChannels = mock(() =>
	failure ? Promise.reject(failure) : Promise.resolve()
);

const ScrapeJob = {
	create: mock((fields: Record<string, unknown>) => {
		const job = {
			...fields,
			// Like an ObjectId: a string in JSON and through toString.
			_id: { toJSON: () => "job-1", toString: () => "job-1" },
			inputSize: fields.inputSize as number,
			save: () => {
				savedJobs.push({ inputSize: job.inputSize });
				return Promise.resolve();
			},
		};
		return Promise.resolve(job);
	}),
};
const RawSource = {
	findOneAndUpdate: mock(
		(filter: { url: string } & Record<string, unknown>, update: unknown) => {
			upserts.push({ filter, update });
			const updatedExisting = knownUrls.has(filter.url);
			knownUrls.add(filter.url);
			return Promise.resolve({ lastErrorObject: { updatedExisting } });
		}
	),
};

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
	discoverGitHubStars,
	ingestAllDiscordChannels,
	ingestTelegramPosts,
}));
mock.module("@updatenight/db", () => ({
	connectMongo: () => Promise.resolve(),
	embeddedEntryIds: () => Promise.resolve(embeddedIds),
	Entry,
	RawSource,
	ScrapeJob,
}));
mock.module("@updatenight/ai", () => ({ embedEntry }));

const { cron } = await import("./cron.ts");

const originalSecret = process.env.CRON_SECRET;
const originalError = console.error;

beforeEach(() => {
	process.env.CRON_SECRET = SECRET;
	console.error = () => undefined;
	candidates = [];
	knownUrls = new Set();
	upserts = [];
	savedJobs = [];
	failure = null;
	publishedEntries = [];
	embeddedIds = new Set();
	entryQueries = [];
	failingEmbeds = new Set();
	for (const fn of [
		discoverGitHubStars,
		ingestTelegramPosts,
		ingestAllDiscordChannels,
		embedEntry,
		ScrapeJob.create,
		RawSource.findOneAndUpdate,
	]) {
		fn.mockClear();
	}
});

afterAll(() => {
	console.error = originalError;
	if (originalSecret === undefined) {
		delete process.env.CRON_SECRET;
	} else {
		process.env.CRON_SECRET = originalSecret;
	}
});

function run(path: string, secret: string | null = SECRET) {
	return cron.request(path, {
		method: "POST",
		headers: secret ? { "x-cron-secret": secret } : {},
	});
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
		expect(discoverGitHubStars).not.toHaveBeenCalled();
		expect(ingestTelegramPosts).not.toHaveBeenCalled();
		expect(ingestAllDiscordChannels).not.toHaveBeenCalled();
		expect(embedEntry).not.toHaveBeenCalled();
	});
});

describe("GitHub stars job", () => {
	it("queues each new starred repository once and counts only the new ones", async () => {
		knownUrls.add("https://github.com/acme/known");
		candidates = [
			{ url: "https://github.com/acme/new-one", rawText: "one" },
			{ url: "https://github.com/acme/known", rawText: "known" },
			{ url: "https://github.com/acme/new-two", rawText: "two" },
		];
		const response = await run("/github-stars");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			jobId: "job-1",
			newSources: 2,
			total: 3,
		});
		expect(upserts.map((call) => call.filter)).toEqual(
			candidates.map((candidate) => ({ kind: "github", url: candidate.url }))
		);
		// An existing row is never overwritten: everything sits in $setOnInsert.
		for (const { update } of upserts) {
			expect(Object.keys(update as object)).toEqual(["$setOnInsert"]);
		}
		expect(savedJobs).toEqual([{ inputSize: 2 }]);
	});

	it("records an empty job when nothing was starred", async () => {
		const response = await run("/github-stars");

		expect(await response.json()).toEqual({
			jobId: "job-1",
			newSources: 0,
			total: 0,
		});
		expect(upserts).toEqual([]);
	});

	it("answers 500 with the reason and writes no job when discovery fails", async () => {
		failure = new Error("rate limited");
		const response = await run("/github-stars");

		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({ error: "rate limited" });
		expect(ScrapeJob.create).not.toHaveBeenCalled();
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
