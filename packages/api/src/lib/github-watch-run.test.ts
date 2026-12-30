import { describe, expect, it } from "bun:test";
import { createWatchRunner } from "./github-watch-run.ts";

interface Stats {
	checked: number;
	unavailableRepos: string[];
}

/** A runner whose job ends when the test says so. */
function harness(answerMs: number) {
	const lines: string[] = [];
	const jobs: PromiseWithResolvers<Stats>[] = [];
	const start = createWatchRunner<Stats>({
		answerMs,
		log: (line) => lines.push(line),
		run: () => {
			const job = Promise.withResolvers<Stats>();
			jobs.push(job);
			return job.promise;
		},
	});
	return { jobs, lines, start };
}

const STATS: Stats = { checked: 3, unavailableRepos: ["acme/private"] };
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

describe("the GitHub watch behind its cron route", () => {
	it("answers the counts of a quick run and logs them without names", async () => {
		const { jobs, lines, start } = harness(1000);
		const answer = start({});
		jobs[0]?.resolve(STATS);

		expect(await answer).toEqual({ counts: { checked: 3 }, state: "done" });
		expect(lines).toEqual(['github-watch: done {"checked":3}']);
	});

	it("answers before a slow run ends, refuses a second one and logs the end", async () => {
		const { jobs, lines, start } = harness(1);

		expect(await start({})).toEqual({ state: "running" });
		expect(await start({})).toEqual({ state: "busy" });
		expect(jobs).toHaveLength(1);

		jobs[0]?.resolve(STATS);
		await settled();
		expect(lines).toEqual(['github-watch: done {"checked":3}']);
		expect(await start({})).toEqual({ state: "running" });
		expect(jobs).toHaveLength(2);
	});

	it("logs a failure after the answer and is free again", async () => {
		const { jobs, lines, start } = harness(1);

		expect(await start({})).toEqual({ state: "running" });
		jobs[0]?.reject(new Error("database away"));
		await settled();
		expect(lines).toEqual(["github-watch: failed: database away"]);
		expect(await start({})).toEqual({ state: "running" });
	});

	it("hands a quick failure to the route", async () => {
		const { jobs, start } = harness(1000);
		const answer = start({});
		jobs[0]?.reject(new Error("database away"));

		await expect(answer).rejects.toThrow("database away");
	});
});
