import { describe, expect, test } from "bun:test";
import { FakeClaimJobs } from "../testing/fake-claim-jobs.ts";
import { StageLimitError } from "./deps.ts";
import {
	type Doc,
	FakeLimitError,
	fakeDeps,
	okPage,
	promptItems,
} from "./fake-store.ts";
import { NEWS_SYSTEM } from "./news-rules.ts";
import {
	claimAndRun,
	runOneJob,
	runPipeline,
	runPipelineForJob,
} from "./pipeline.ts";
import { TRIAGE_SYSTEM } from "./triage-rules.ts";

const TRIAGE: Record<string, Doc> = {
	"https://acme.dev": { type: "catalog", kind: "tool" },
	"https://blog.dev/launch": { type: "news" },
	"https://meme.dev": { type: "skip", skipReason: "meme" },
};

/** One scripted model for all three stages, told apart by system prompt. */
function answer(prompt: string, system: string): unknown {
	if (system === TRIAGE_SYSTEM) {
		return {
			items: promptItems(prompt).map((item) => ({
				id: item.id,
				...(TRIAGE[item.url] ?? { type: "skip", skipReason: "chatter" }),
			})),
		};
	}
	if (system === NEWS_SYSTEM) {
		return {
			items: promptItems(prompt).map((item) => ({
				id: item.id,
				title: "Blog ships version 2",
				summary: "Blog released version 2 with faster sync.",
				sourceName: "Blog",
				category: "launch",
				sentiment: "neutral",
			})),
		};
	}
	return {
		verdict: "entry",
		kind: "tool",
		name: "Acme",
		tagline: "Deploy previews for every pull request",
		description: "Acme builds a preview deployment for each pull request.",
		homepageUrl: "https://acme.dev",
		categories: ["Developer Tools"],
		confidence: 0.9,
	};
}

function row(url: string, kind = "discord"): Doc {
	return {
		kind,
		url,
		processed: false,
		sourceDate: new Date("2025-01-01T00:00:00.000Z"),
		rawPayload: { channelName: "tools", text: url, messageId: `m-${url}` },
	};
}

function setup(script: typeof answer = answer) {
	const fake = fakeDeps({ answer: script, content: (url) => okPage(url) });
	for (const url of Object.keys(TRIAGE)) {
		fake.RawSource.seed(row(url));
	}
	return fake;
}

function stageOf(system: string): string {
	if (system === TRIAGE_SYSTEM) {
		return "triage";
	}
	return system === NEWS_SYSTEM ? "news" : "extract";
}

describe("pipeline of the AI stages", () => {
	test("runs triage, extract and news in order, each with its own job", async () => {
		const fake = setup();

		const result = await runPipeline(fake.deps, { concurrency: 2 });

		expect(result.triage).toMatchObject({ triaged: 3, catalog: 1, news: 1 });
		expect(result.extract).toMatchObject({ items: 1, written: 1 });
		expect(result.news).toMatchObject({ items: 1, written: 1 });
		expect(fake.prompts.map(({ system }) => stageOf(system))).toEqual([
			"triage",
			"extract",
			"news",
		]);
		expect(fake.ScrapeJob.all().map((job) => [job.stage, job.status])).toEqual([
			["triage", "done"],
			["extract", "done"],
			["news", "done"],
		]);
		expect(fake.RawSource.one({ url: "https://acme.dev" })?.entryId).toBe(
			fake.Entry.docs[0]?._id
		);
		expect(fake.RawSource.one({ url: "https://blog.dev/launch" })?.newsId).toBe(
			fake.News.docs[0]?._id
		);
	});

	test("an admin import job gets every stage's stats, the written count and the pipeline counts", async () => {
		const fake = setup();
		fake.RawSource.seed(row("https://elsewhere.dev", "telegram"));
		fake.ScrapeJob.seed("run1", {
			status: "running",
			sourceKind: "discord",
			stats: { ingest: { inserted: 3 } },
			errors: [],
		});

		const result = await runPipelineForJob(
			"run1",
			{ kinds: ["discord"] },
			fake.deps
		);

		expect(result.extract.written + result.news.written).toBe(2);
		expect(fake.ScrapeJob.all()).toHaveLength(1);
		const job = fake.ScrapeJob.get("run1");
		// The caller closes the job; the stages leave it running.
		expect(job.status).toBe("running");
		expect(job.extractedCount).toBe(2);
		expect(job.stats).toMatchObject({
			ingest: { inserted: 3 },
			triage: { triaged: 3 },
			extract: { written: 1 },
			news: { written: 1 },
			pipeline: {
				ingested: 4,
				triaged: 3,
				extracted: 1,
				newsWritten: 1,
				skipped: 1,
				waitingTriage: 1,
				waitingExtract: 0,
				waitingNews: 0,
			},
		});
		expect(fake.RawSource.one({ kind: "telegram" })?.triage).toBeUndefined();
	});

	test("a subscription limit stops the run, is logged and thrown", async () => {
		const fake = setup((prompt, system) => {
			if (system !== TRIAGE_SYSTEM) {
				throw new FakeLimitError();
			}
			return answer(prompt, system);
		});
		fake.ScrapeJob.seed("run1", { status: "running", stats: {}, errors: [] });

		const error = await runPipelineForJob("run1", {}, fake.deps).catch(
			(caught: unknown) => caught
		);

		expect(error).toBeInstanceOf(StageLimitError);
		expect(fake.lines).toContain((error as StageLimitError).message);
		expect(fake.prompts.map(({ system }) => stageOf(system))).toEqual([
			"triage",
			"extract",
		]);
		const job = fake.ScrapeJob.get("run1");
		expect(job.retryAt).toEqual(new FakeLimitError().retryAt);
		expect((job.stats as Doc).pipeline).toBeUndefined();
	});

	test("other errors are thrown without the limit log line", async () => {
		const fake = setup();
		fake.deps.ai.requireLogin = () => {
			throw new Error("no Claude login");
		};
		await expect(runPipelineForJob("run1", {}, fake.deps)).rejects.toThrow(
			"no Claude login"
		);
		expect(fake.lines).toEqual([]);
	});

	test("an unknown job id fails at the first stage", async () => {
		const fake = setup();
		const result = await runPipelineForJob("gone", {}, fake.deps).catch(
			(caught: unknown) => caught
		);
		expect(result).toBeInstanceOf(Error);
		expect((result as Error).message).toBe("Scrape job gone not found");
	});
});

describe("one import of a kind at a time", () => {
	function setupJobs() {
		const fake = setup();
		const jobs = new FakeClaimJobs();
		fake.deps.models.ScrapeJob = jobs;
		return { ...fake, jobs };
	}

	test("a second start of a kind answers the running job and starts nothing", async () => {
		const { deps, jobs, prompts } = setupJobs();
		jobs.seed({
			aliveAt: new Date(),
			claim: "import:discord",
			status: "running",
		});

		expect(await claimAndRun("discord", deps)).toBe("job1");
		expect(await runOneJob("discord", deps)).toEqual({
			errors: [],
			jobId: "job1",
			status: "running",
			url: "",
		});
		expect(jobs.docs).toHaveLength(1);
		expect(prompts).toEqual([]);
	});

	test("two starts in the same instant run once", async () => {
		const { deps, jobs } = setupJobs();
		const [first, second] = await Promise.all([
			claimAndRun("discord", deps),
			claimAndRun("discord", deps),
		]);
		expect(first).toBe(second);
		expect(jobs.docs).toHaveLength(1);
		expect(jobs.docs[0]).toMatchObject({
			inputSize: 3,
			sourceKind: "discord",
		});
	});

	test("an import whose process stopped does not hold up the button", async () => {
		const { deps, jobs } = setupJobs();
		jobs.seed({
			aliveAt: new Date(Date.now() - 10 * 60_000),
			claim: "import:discord",
			status: "running",
		});

		const result = await runOneJob("discord", deps);

		expect(result).toMatchObject({ jobId: "job2", status: "done" });
		expect(result.url).not.toBe("");
		expect(jobs.docs[0]?.status).toBe("failed");
	});
});
