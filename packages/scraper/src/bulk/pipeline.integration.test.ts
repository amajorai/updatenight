import { afterAll, beforeAll, expect, test } from "bun:test";
import { Entry } from "@updatenight/db/models/entry.model";
import { News } from "@updatenight/db/models/news.model";
import { RawSource } from "@updatenight/db/models/raw-source.model";
import { ScrapeJob } from "@updatenight/db/models/scrape-job.model";
import type { SourceContent } from "./content.ts";
import { type PipelineDeps, StageLimitError } from "./deps.ts";
import { runExtract } from "./extract.ts";
import { ingestMessages } from "./ingest.ts";
import { pipelineCounts } from "./job.ts";
import { runNews } from "./news.ts";
import type { SourceMessage } from "./shares.ts";
import { runTriage } from "./triage.ts";

// The scraper package has no direct mongoose dependency: use the models' own.
const mongoose = RawSource.base;

// Runs only with BULK_TEST_MONGO_URL set, against its own random database
// that is dropped afterwards. Never point it at a database name in use.
const uri = process.env.BULK_TEST_MONGO_URL;
const dbName = `bulk_pipeline_test_${crypto.randomUUID().replaceAll("-", "")}`;
const integrationTest = uri ? test : test.skip;

type Row = any;

function findRow(
	model: { findOne: (filter: object) => { lean: () => Promise<unknown> } },
	filter: object
): Promise<Row> {
	return model.findOne(filter).lean();
}

class FakeLimitError extends Error {
	readonly retryAt = new Date("2030-01-01T00:00:00Z");
}

interface PromptItem {
	id: string;
	url: string;
}

const ITEMS_RE = /<items>\n([\s\S]*)\n<\/items>/;

function promptItems(prompt: string): PromptItem[] {
	const match = ITEMS_RE.exec(prompt);
	return match ? (JSON.parse(match[1] ?? "[]") as PromptItem[]) : [];
}

const triageAnswers: Record<string, object> = {
	"https://acme.dev": { type: "catalog", kind: "tool" },
	"https://existing.io": { type: "catalog", kind: "tool" },
	"https://blog.example.com/launch": { type: "news" },
	"https://x.com/someone/status/1": { type: "skip", skipReason: "chatter" },
};

let triageCalls = 0;
let dropNextTriageItem: string | null = "https://blog.example.com/launch";
let limitOnNextCall = false;

function fakeAnswer(prompt: string, system: string) {
	if (limitOnNextCall) {
		limitOnNextCall = false;
		throw new FakeLimitError("limit");
	}
	if (system.includes("You sort links")) {
		triageCalls++;
		const items = promptItems(prompt)
			.filter((item) => item.url !== dropNextTriageItem)
			.map((item) => ({ id: item.id, ...triageAnswers[item.url] }));
		dropNextTriageItem = null;
		return { object: { items }, usage: {} };
	}
	if (system.includes("news items")) {
		const items = promptItems(prompt).map((item) => ({
			id: item.id,
			title: "Example ships version 2",
			summary: "Example released version 2 with a faster sync engine.",
			sourceName: "Example Blog",
			category: "launch",
			sentiment: "neutral",
			topics: ["Sync"],
		}));
		return { object: { items }, usage: {} };
	}
	return {
		object: {
			verdict: "entry",
			kind: "tool",
			name: "Acme",
			tagline: "Deploy previews for every pull request",
			description: "Acme builds a preview deployment for each pull request.",
			homepageUrl: "https://acme.dev",
			pricing: "freemium",
			categories: ["devops", "Developer Tools"],
			tags: ["Preview Deploys"],
			confidence: 0.9,
		},
		usage: {},
	};
}

const fakeQuery = ((prompt: string, system: string) =>
	Promise.resolve().then(() =>
		fakeAnswer(prompt, system)
	)) as unknown as PipelineDeps["ai"]["queryObject"];

function page(url: string): SourceContent {
	return {
		state: "ok",
		url,
		text: "Acme builds preview deployments. ".repeat(20),
		meta: { title: "Acme", description: "Preview deployments" },
	};
}

const deps: PipelineDeps = {
	ai: {
		queryObject: fakeQuery,
		triageModel: "fake-triage",
		extractModel: "fake-extract",
		limitRetryAt: (error) =>
			error instanceof FakeLimitError ? error.retryAt : null,
		requireLogin: () => undefined,
	},
	assertPublicUrl: async () => undefined,
	connect: async () => undefined,
	fetchContent: async (url) => page(url),
	log: () => undefined,
	models: { Entry, News, RawSource, ScrapeJob },
	now: () => new Date("2026-11-26T12:00:00Z"),
	resolveBrandId: async () => undefined,
};

function message(
	id: string,
	text: string,
	overrides: Partial<SourceMessage> = {}
): SourceMessage {
	return {
		kind: "discord",
		id,
		channelId: "c1",
		channelName: "tools",
		date: new Date("2025-01-01T00:00:00Z"),
		text,
		embeds: [],
		...overrides,
	};
}

const messages: SourceMessage[] = [
	message("m1", "nice tool https://www.acme.dev/?utm_source=discord"),
	message("m2", "again https://acme.dev/", {
		date: new Date("2024-12-01T00:00:00Z"),
	}),
	message("m3", "https://existing.io"),
	message("m4", "https://blog.example.com/launch", {
		channelName: "news",
		embeds: [
			{
				title: "Example ships version 2",
				description: "A faster sync engine and a new CLI.",
				siteName: "Example Blog",
			},
		],
	}),
	message(
		"m5",
		"lol https://tenor.com/view/cat-123 https://twitter.com/someone/status/1?s=20"
	),
];

beforeAll(async () => {
	if (uri) {
		await mongoose.connect(uri, { dbName });
		await RawSource.init();
		await Entry.create({
			kind: "tool",
			slug: "existing",
			name: "Existing",
			homepageUrl: "https://www.existing.io/",
			status: "published",
			aiProcessed: true,
			source: { kind: "github" },
		});
		// A legacy row from the old scraper, keyed by a non-canonical URL.
		await RawSource.create({
			kind: "discord",
			url: "https://www.acme.dev/",
			processed: false,
			sourceDate: new Date("2025-02-01T00:00:00Z"),
		});
	}
});

afterAll(async () => {
	if (uri && mongoose.connection.db?.databaseName === dbName) {
		await mongoose.connection.db.dropDatabase();
	}
	await mongoose.disconnect();
});

integrationTest(
	"ingest canonicalizes, skips media, reconciles legacy rows and reruns cleanly",
	async () => {
		const first = await ingestMessages(deps, messages);
		expect(first.urls).toBe(4);
		const rows = await RawSource.find({}).lean();
		expect(rows.map((row) => row.url).sort()).toEqual([
			"https://acme.dev",
			"https://blog.example.com/launch",
			"https://existing.io",
			"https://x.com/someone/status/1",
		]);
		const acme = rows.find((row) => row.url === "https://acme.dev");
		expect(acme?.sourceDate?.toISOString()).toBe("2024-12-01T00:00:00.000Z");
		expect((acme?.rawPayload as { shares: number }).shares).toBe(2);

		const again = await ingestMessages(deps, messages);
		expect(again.inserted).toBe(0);
		expect(again.updated).toBe(0);
		expect(await RawSource.countDocuments({})).toBe(4);
	}
);

integrationTest(
	"triage leaves an unanswered item for a later batch and never redoes answered ones",
	async () => {
		const first = await runTriage(deps, { concurrency: 2 });
		expect(first.triaged).toBe(3);
		expect(first.missing).toBe(1);
		const waiting = await findRow(RawSource, {
			url: "https://blog.example.com/launch",
		});
		expect(waiting?.triage).toBeUndefined();
		expect(waiting?.attempts).toBe(1);

		const second = await runTriage(deps, { concurrency: 2 });
		expect(second.items).toBe(1);
		expect(second.news).toBe(1);
		const third = await runTriage(deps, {});
		expect(third.items).toBe(0);
		expect(triageCalls).toBe(2);
	}
);

integrationTest(
	"extract writes one entry, links the existing one and reruns cleanly",
	async () => {
		const result = await runExtract(deps, { concurrency: 2 });
		expect(result.written).toBe(1);
		expect(result.linked).toBe(1);
		const acme = await findRow(Entry, { name: "Acme" });
		expect(acme?.status).toBe("published");
		expect(acme?.categories).toEqual(["DevOps and Cloud", "Developer Tools"]);
		expect(acme?.source?.kind).toBe("discord");
		expect(acme?.aiProcessed).toBe(true);
		const linked = await findRow(RawSource, { url: "https://existing.io" });
		expect(linked?.processed).toBe(true);
		expect(String(linked?.entryId)).toBe(
			String((await findRow(Entry, { slug: "existing" }))?._id)
		);

		const again = await runExtract(deps, {});
		expect(again.items).toBe(0);
		expect(await Entry.countDocuments({})).toBe(2);
	}
);

integrationTest("news writes once and reruns cleanly", async () => {
	const result = await runNews(deps, {});
	expect(result.written).toBe(1);
	const news = await findRow(News, {});
	expect(news?.sourceUrl).toBe("https://blog.example.com/launch");
	expect(news?.status).toBe("published");
	expect(news?.postedAt?.toISOString()).toBe("2025-01-01T00:00:00.000Z");

	const again = await runNews(deps, {});
	expect(again.items).toBe(0);
	expect(await News.countDocuments({})).toBe(1);

	const counts = await pipelineCounts(deps.models);
	expect(counts.extracted).toBe(2);
	expect(counts.newsWritten).toBe(1);
	expect(counts.waitingTriage).toBe(0);
});

integrationTest(
	"a subscription limit stops the stage with a retry time",
	async () => {
		await ingestMessages(deps, [message("m9", "https://other.dev")]);
		limitOnNextCall = true;
		const error = await runTriage(deps, {}).catch((caught) => caught);
		expect(error).toBeInstanceOf(StageLimitError);
		expect((error as StageLimitError).retryAt.toISOString()).toBe(
			"2030-01-01T00:00:00.000Z"
		);
		const row = await findRow(RawSource, { url: "https://other.dev" });
		expect(row?.triage).toBeUndefined();
		expect(row?.attempts ?? 0).toBe(0);
	}
);
