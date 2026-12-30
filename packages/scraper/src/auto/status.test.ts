import { describe, expect, test } from "bun:test";
import { runView } from "./status.ts";

describe("runView", () => {
	test("carries the articles written, refused and failed in the run", () => {
		const run = runView({
			_id: "job1",
			stats: {
				compiled: {
					asked: 4,
					compiled: 1,
					failed: 1,
					linked: 6,
					refused: 2,
					skipped: 3,
				},
			},
			status: "done",
		});
		expect(run).toMatchObject({
			articlesFailed: 1,
			articlesRefused: 2,
			articlesWritten: 1,
		});
	});

	test("has no article counts when the step did not run", () => {
		const run = runView({ _id: "job2", stats: {}, status: "done" });
		expect(run.articlesFailed).toBeUndefined();
		expect(run.articlesRefused).toBeUndefined();
		expect(run.articlesWritten).toBeUndefined();
	});
});
