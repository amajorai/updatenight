import { beforeEach, describe, expect, mock, test } from "bun:test";

type Doc = Record<string, unknown>;

const log: string[] = [];
const jobs = new Map<string, Doc>();
const updates: Array<{ filter: Doc; update: Doc }> = [];
const fakeDeps = {
	connect: () => {
		log.push("connect");
		return Promise.resolve();
	},
	log: () => undefined,
};
let pipelineError: Error | undefined;

mock.module("@updatenight/db", () => ({
	ScrapeJob: {
		findById: (id: string) => Promise.resolve(jobs.get(id) ?? null),
		updateOne: (filter: Doc, update: Doc) => {
			updates.push({ filter, update });
			return Promise.resolve();
		},
	},
}));
mock.module("./bulk/deps.ts", () => ({
	loadPipelineDeps: () => Promise.resolve(fakeDeps),
}));
mock.module("./bulk/ingest.ts", () => ({
	ingestMessages: (_deps: unknown, messages: string[], options?: Doc) => {
		log.push(`ingest ${messages.join(",")} ${JSON.stringify(options ?? {})}`);
		return Promise.resolve({ inserted: messages.length });
	},
	loadDiscordMessages: () => Promise.resolve(["d1", "d2"]),
	loadGithubStarMessages: () =>
		Promise.resolve({ messages: ["g1"], archived: 4 }),
	loadTelegramMessages: (options: Doc) => {
		log.push(`telegram options ${JSON.stringify(options)}`);
		return Promise.resolve(["t1"]);
	},
}));
mock.module("./bulk/pipeline.ts", () => ({
	runPipelineForJob: (jobId: string, options: Doc, deps: unknown) => {
		log.push(
			`pipeline ${jobId} ${JSON.stringify(options)} ${deps === fakeDeps}`
		);
		return pipelineError ? Promise.reject(pipelineError) : Promise.resolve();
	},
}));

const {
	ingestGithubStars,
	runDiscordImport,
	runGithubImport,
	runTelegramImport,
} = await import("./imports.ts");

/** A ScrapeJob document whose saves record the status at save time. */
function seedJob(id: string): Doc {
	const doc: Doc = { _id: id, status: "queued" };
	doc.save = () => {
		log.push(`save ${doc.status}`);
		return Promise.resolve(doc);
	};
	jobs.set(id, doc);
	return doc;
}

beforeEach(() => {
	log.length = 0;
	updates.length = 0;
	jobs.clear();
	pipelineError = undefined;
});

describe("chat imports", () => {
	test("Discord marks the job running, ingests, runs the pipeline and ends done", async () => {
		seedJob("job1");
		await runDiscordImport("job1", 25);
		expect(log).toEqual([
			"save running",
			"connect",
			"ingest d1,d2 {}",
			'pipeline job1 {"kinds":["discord"],"limit":25} true',
		]);
		expect(updates).toHaveLength(1);
		expect(updates[0].filter).toEqual({ _id: "job1" });
		const set = (updates[0].update as { $set: Doc }).$set;
		expect(set.status).toBe("done");
		expect(set.completedAt).toBeInstanceOf(Date);
	});

	test("Telegram ingests the full history with no day window", async () => {
		seedJob("job2");
		await runTelegramImport("job2", 5);
		expect(log).toContain("telegram options {}");
		expect(log).toContain("ingest t1 {}");
		expect(log.at(-1)).toBe(
			'pipeline job2 {"kinds":["telegram"],"limit":5} true'
		);
	});

	test("GitHub ingests the stars and passes on the archived count", async () => {
		seedJob("job3");
		await runGithubImport("job3", 1);
		expect(log).toContain('ingest g1 {"skippedArchived":4}');
		expect(log.at(-1)).toBe(
			'pipeline job3 {"kinds":["github"],"limit":1} true'
		);
	});

	test("a failure is recorded on the job instead of thrown", async () => {
		seedJob("job4");
		pipelineError = new Error("triage exploded");
		await expect(runDiscordImport("job4", 3)).resolves.toBeUndefined();
		expect(updates).toHaveLength(1);
		const update = updates[0].update as { $push: Doc; $set: Doc };
		expect(update.$set.status).toBe("failed");
		expect(update.$set.completedAt).toBeInstanceOf(Date);
		expect(update.$push).toEqual({ errors: "triage exploded" });
	});

	test("a thrown non-Error is recorded as text", async () => {
		seedJob("job5");
		pipelineError = "plain failure" as unknown as Error;
		await runDiscordImport("job5", 3);
		expect((updates[0].update as { $push: Doc }).$push).toEqual({
			errors: "plain failure",
		});
	});

	test("a missing job does nothing at all", async () => {
		await runDiscordImport("gone", 3);
		expect(log).toEqual([]);
		expect(updates).toEqual([]);
	});
});

describe("ingestGithubStars", () => {
	test("connects and stores the stars without running the pipeline", async () => {
		expect(await ingestGithubStars()).toEqual({ inserted: 1 } as never);
		expect(log).toEqual(["connect", 'ingest g1 {"skippedArchived":4}']);
	});
});
