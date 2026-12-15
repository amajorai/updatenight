import { describe, expect, test } from "bun:test";
import { StageLimitError } from "./deps.ts";
import {
	type Doc,
	FakeLimitError,
	FIXED_NOW,
	fakeDeps,
	promptItems,
} from "./fake-store.ts";
import { GITHUB_STARS_CHANNEL } from "./shares.ts";
import { runTriage } from "./triage.ts";

const DAY_MS = 86_400_000;
const START = Date.parse("2025-01-01T00:00:00.000Z");

function chatRow(url: string, day: number, fields: Doc = {}): Doc {
	return {
		kind: "discord",
		url,
		processed: false,
		sourceDate: new Date(START + day * DAY_MS),
		rawPayload: {
			channelName: "tools",
			text: `have a look ${url}`,
			messageId: `m-${url}`,
			messageIds: [`m-${url}`],
			shares: 1,
			embeds: [],
		},
		...fields,
	};
}

/** Answers every prompt item by URL from `table`; unknown URLs are skipped. */
function answerByUrl(table: Record<string, Doc>) {
	return (prompt: string) => ({
		items: promptItems(prompt).map((item) => ({
			id: item.id,
			...(table[item.url] ?? { type: "skip", skipReason: "chatter" }),
		})),
	});
}

function rowsOf(count: number, kind = "discord"): Doc[] {
	return Array.from({ length: count }, (_, index) =>
		chatRow(`https://site${index}.dev`, index, { kind })
	);
}

describe("triage stage", () => {
	test("sorts every waiting row once, oldest first, and records the decision", async () => {
		const fake = fakeDeps({
			answer: answerByUrl({
				"https://acme.dev": { type: "catalog", kind: "tool" },
				"https://blog.dev/launch": { type: "news" },
				"https://meme.dev": { type: "skip", skipReason: "meme" },
				"https://github.com/acme/cli": { type: "catalog", kind: "mcp" },
			}),
		});
		const { RawSource } = fake;
		const acme = RawSource.seed(
			chatRow("https://acme.dev", 3, { attempts: 1, lastError: "timeout" })
		);
		const blog = RawSource.seed(
			chatRow("https://blog.dev/launch", 1, {
				rawPayload: undefined,
				rawText: "Blog launch post https://blog.dev/launch",
			})
		);
		const meme = RawSource.seed(chatRow("https://meme.dev", 2));
		const star = RawSource.seed({
			...chatRow("https://github.com/acme/cli", 0, { kind: "github" }),
			rawPayload: { channelName: GITHUB_STARS_CHANNEL, text: "acme/cli" },
		});
		const done = RawSource.seed(
			chatRow("https://done.dev", 0, { triage: { type: "news" } })
		);
		const failed = RawSource.seed(
			chatRow("https://failed.dev", 0, { failed: true })
		);
		const merged = RawSource.seed(
			chatRow("https://merged.dev", 0, { mergedInto: "raw1" })
		);
		const legacyGithub = RawSource.seed({
			kind: "github",
			url: "https://github.com/old/import",
			processed: false,
		});

		const result = await runTriage(fake.deps);

		expect(fake.counters).toEqual({ connects: 1, logins: 1 });
		expect(fake.prompts).toHaveLength(1);
		const [asked] = fake.prompts;
		expect(asked?.model).toBe("fake-triage");
		expect(asked?.prompt).toStartWith("Today is 2026-11-30.");
		const items = promptItems(asked?.prompt ?? "");
		expect(items.map((item) => item.url)).toEqual([
			"https://github.com/acme/cli",
			"https://blog.dev/launch",
			"https://meme.dev",
			"https://acme.dev",
		]);
		expect(items[1]).toMatchObject({
			shared: "2025-01-02",
			text: "Blog launch post https://blog.dev/launch",
		});
		expect(items[3]).toMatchObject({ channel: "tools" });

		expect(result).toMatchObject({
			items: 4,
			calls: 1,
			triaged: 4,
			catalog: 2,
			news: 1,
			skip: 1,
			missing: 0,
			errors: 0,
		});
		expect(RawSource.byId(acme)).toMatchObject({
			triage: { type: "catalog", kind: "tool", model: "fake-triage" },
			attempts: 0,
			processed: false,
		});
		expect(RawSource.byId(acme)?.lastError).toBeUndefined();
		expect(getTriage(RawSource.byId(acme)).at).toEqual(FIXED_NOW);
		expect(RawSource.byId(blog)).toMatchObject({
			triage: { type: "news" },
			processed: false,
		});
		expect(RawSource.byId(meme)).toMatchObject({
			triage: { type: "skip", skipReason: "meme" },
			processed: true,
		});
		expect(RawSource.byId(star)).toMatchObject({
			triage: { type: "catalog", kind: "mcp" },
		});
		for (const untouched of [done, failed, merged, legacyGithub]) {
			expect(
				RawSource.updates.some((u) => u.filter._id === untouched)
			).toBeFalse();
		}

		const [job] = fake.ScrapeJob.all();
		expect(job).toMatchObject({
			status: "done",
			stage: "triage",
			sourceKind: "bulk",
			inputSize: 4,
			extractedCount: 4,
			stats: { triage: { triaged: 4, catalog: 2 } },
		});
	});

	test("batch size stays between 10 and 15 items per call", async () => {
		const sizes = async (batchSize?: number) => {
			const fake = fakeDeps({ answer: answerByUrl({}) });
			for (const row of rowsOf(25)) {
				fake.RawSource.seed(row);
			}
			await runTriage(fake.deps, { batchSize, concurrency: 1 });
			return fake.prompts.map(({ prompt }) => promptItems(prompt).length);
		};
		expect(await sizes()).toEqual([12, 12, 1]);
		expect(await sizes(3)).toEqual([10, 10, 5]);
		expect(await sizes(40)).toEqual([15, 10]);
	});

	test("limit and kinds narrow the rows", async () => {
		const fake = fakeDeps({ answer: answerByUrl({}) });
		for (const row of [...rowsOf(3), ...rowsOf(2, "telegram")]) {
			fake.RawSource.seed(row);
		}
		const result = await runTriage(fake.deps, {
			kinds: ["telegram"],
			limit: 1,
		});
		expect(result.items).toBe(1);
		const triaged = fake.RawSource.docs.filter((row) => row.triage);
		expect(triaged).toHaveLength(1);
		expect(triaged[0]).toMatchObject({
			kind: "telegram",
			url: "https://site0.dev",
		});
	});

	test("an item without a usable answer stays untriaged and counts an attempt", async () => {
		const fake = fakeDeps({
			answer: (prompt) => ({
				items: promptItems(prompt).flatMap((item) => {
					if (item.url === "https://answered.dev") {
						return [{ id: item.id, type: "news" }];
					}
					if (item.url === "https://no-kind.dev") {
						// A catalog answer without a valid kind is no answer.
						return [{ id: item.id, type: "catalog", kind: "spaceship" }];
					}
					return [];
				}),
			}),
		});
		const { RawSource } = fake;
		RawSource.seed(chatRow("https://answered.dev", 0));
		const noKind = RawSource.seed(chatRow("https://no-kind.dev", 1));
		const lastTry = RawSource.seed(
			chatRow("https://left-out.dev", 2, { attempts: 2 })
		);

		const result = await runTriage(fake.deps);

		expect(result).toMatchObject({ triaged: 1, missing: 2, errors: 0 });
		expect(RawSource.byId(noKind)).toMatchObject({
			attempts: 1,
			failed: false,
			lastError: "triage: no answer for this item",
		});
		expect(RawSource.byId(noKind)?.triage).toBeUndefined();
		// Giving up on an item the model never answers skips it with the reason.
		expect(RawSource.byId(lastTry)).toMatchObject({
			attempts: 3,
			failed: false,
			processed: true,
			triage: {
				type: "skip",
				skipReason: "the model gave no triage answer (gave up after 3 tries)",
			},
		});
		expect(fake.ScrapeJob.all()[0]?.status).toBe("done");
	});

	test("a failed call counts an attempt on every row of its batch and the stage goes on", async () => {
		let calls = 0;
		const fake = fakeDeps({
			answer: (prompt) => {
				calls++;
				if (calls === 1) {
					throw new Error("model returned junk");
				}
				return answerByUrl({})(prompt);
			},
		});
		for (const row of rowsOf(11)) {
			fake.RawSource.seed(row);
		}

		const result = await runTriage(fake.deps, {
			batchSize: 10,
			concurrency: 1,
		});

		expect(result).toMatchObject({ calls: 2, errors: 1, triaged: 1 });
		const firstBatch = fake.RawSource.docs.slice(0, 10);
		for (const row of firstBatch) {
			expect(row).toMatchObject({
				attempts: 1,
				failed: false,
				lastError: "triage: model returned junk",
			});
			expect(row.triage).toBeUndefined();
		}
		expect(fake.RawSource.docs[10]?.triage).toMatchObject({ type: "skip" });
		expect(fake.lines).toContain("triage: batch failed: model returned junk");
		expect(fake.ScrapeJob.all()[0]?.status).toBe("done");
	});

	test("a subscription limit stops new calls, fails the job with the retry time and leaves rows alone", async () => {
		const limit = new FakeLimitError();
		const fake = fakeDeps({
			answer: () => {
				throw limit;
			},
		});
		for (const row of rowsOf(11)) {
			fake.RawSource.seed(row);
		}

		const error = await runTriage(fake.deps, {
			batchSize: 10,
			concurrency: 1,
		}).catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(StageLimitError);
		expect((error as StageLimitError).retryAt).toEqual(limit.retryAt);
		expect(fake.prompts).toHaveLength(1);
		expect(fake.RawSource.updates).toEqual([]);
		const [job] = fake.ScrapeJob.all();
		expect(job).toMatchObject({
			status: "failed",
			retryAt: limit.retryAt,
			errors: [limit.message],
		});
	});

	test("work already in flight at a limit still finishes", async () => {
		const fake = fakeDeps({
			answer: (prompt) => {
				const items = promptItems(prompt);
				if (items[0]?.url === "https://site0.dev") {
					throw new FakeLimitError();
				}
				return answerByUrl({})(prompt);
			},
		});
		for (const row of rowsOf(11)) {
			fake.RawSource.seed(row);
		}
		await expect(
			runTriage(fake.deps, { batchSize: 10, concurrency: 2 })
		).rejects.toBeInstanceOf(StageLimitError);
		expect(fake.RawSource.docs[10]?.triage).toMatchObject({ type: "skip" });
		expect(fake.RawSource.docs[0]?.triage).toBeUndefined();
	});

	test("an error other than a limit fails the job and is rethrown as is", async () => {
		const fake = fakeDeps({ answer: answerByUrl({}) });
		fake.RawSource.seed(chatRow("https://acme.dev", 0));
		fake.RawSource.updateOne = () => Promise.reject(new Error("db down"));
		await expect(runTriage(fake.deps)).rejects.toThrow("db down");
		expect(fake.ScrapeJob.all()[0]).toMatchObject({
			status: "failed",
			errors: ["db down"],
		});
	});

	test("without a Claude login nothing is read or written", async () => {
		const fake = fakeDeps();
		fake.deps.ai.requireLogin = () => {
			throw new Error("no Claude login");
		};
		fake.RawSource.seed(chatRow("https://acme.dev", 0));
		await expect(runTriage(fake.deps)).rejects.toThrow("no Claude login");
		expect(fake.counters.connects).toBe(0);
		expect(fake.ScrapeJob.all()).toEqual([]);
		expect(fake.prompts).toEqual([]);
	});

	test("a row triaged by another run meanwhile keeps the first decision", async () => {
		const fake = fakeDeps({
			answer: (prompt) => {
				const row = fake.RawSource.one({ url: "https://acme.dev" });
				if (row) {
					row.triage = { type: "news", model: "other-run" };
				}
				return answerByUrl({
					"https://acme.dev": { type: "catalog", kind: "tool" },
				})(prompt);
			},
		});
		fake.RawSource.seed(chatRow("https://acme.dev", 0));
		await runTriage(fake.deps);
		expect(fake.RawSource.one({ url: "https://acme.dev" })?.triage).toEqual({
			type: "news",
			model: "other-run",
		});
	});

	test("a stage of a full run keeps the run's job open", async () => {
		const fake = fakeDeps({ answer: answerByUrl({}) });
		fake.ScrapeJob.seed("run1", {
			status: "running",
			stage: "ingest",
			stats: { ingest: { inserted: 1 } },
			errors: [],
		});
		fake.RawSource.seed(chatRow("https://acme.dev", 0));
		await runTriage(fake.deps, { jobId: "run1" });
		const job = fake.ScrapeJob.get("run1");
		expect(job).toMatchObject({ status: "running", stage: "triage" });
		expect(job.completedAt).toBeUndefined();
		expect(job.stats).toMatchObject({
			ingest: { inserted: 1 },
			triage: { triaged: 1 },
		});
	});
});

function getTriage(row: Doc | undefined): Doc {
	return (row?.triage ?? {}) as Doc;
}
