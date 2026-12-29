import { describe, expect, test } from "bun:test";
import { MAX_ATTEMPTS } from "./deps.ts";
import { type Doc, FakeCollection, fakeDeps, matches } from "./fake-store.ts";
import { recordFailure, waitingFor } from "./job.ts";
import { runRequeueNoName } from "./requeue-no-name.ts";

const NO_NAME = "extract: answer had no product name";
const SKIPPED = {
	type: "skip",
	kind: "tool",
	skipReason: `the model named no product (gave up after ${MAX_ATTEMPTS} tries)`,
};

function row(name: string, fields: Doc = {}): Doc {
	return {
		kind: "trending",
		url: `https://github.com/acme/${name}`,
		attempts: MAX_ATTEMPTS,
		failed: false,
		lastError: NO_NAME,
		processed: true,
		sourceDate: new Date("2026-12-20T00:00:00Z"),
		triage: SKIPPED,
		...fields,
	};
}

function rows(...docs: Doc[]) {
	const RawSource = new FakeCollection("raw", [["kind", "url"]]);
	const ids = docs.map((doc) => RawSource.seed(doc));
	const lines: string[] = [];
	const run = (options: { limit?: number; write?: boolean }) =>
		runRequeueNoName(RawSource, options, (line) => lines.push(line));
	return { ids, lines, RawSource, run };
}

describe("requeue-no-name", () => {
	test("only reports without --write", async () => {
		const { lines, RawSource, run } = rows(row("agent"));
		expect(await run({})).toEqual({ gaveUp: 1, requeued: 0 });
		expect(RawSource.updates).toEqual([]);
		expect(lines).toEqual([
			"requeue-no-name (dry run): trending https://github.com/acme/agent",
			"requeue-no-name (dry run): 1 rows gave up without a name, 1 taken, 0 given back",
		]);
	});

	test("--write gives a skipped and an older failed row back to extract, once", async () => {
		const { ids, RawSource, run } = rows(
			row("agent"),
			row("old", {
				failed: true,
				processed: false,
				triage: { type: "catalog", kind: "tool" },
			})
		);
		expect(await run({ write: true })).toEqual({ gaveUp: 2, requeued: 2 });
		for (const id of ids) {
			const stored = RawSource.byId(id) as Doc;
			expect(matches(stored, waitingFor("catalog"))).toBe(true);
			expect(stored).toMatchObject({ attempts: 0, processed: false });
			expect(stored.triage).toEqual({ type: "catalog", kind: "tool" });
			expect(stored).not.toHaveProperty("lastError");
		}
		// The second run finds nothing to do.
		expect(await run({ write: true })).toEqual({ gaveUp: 0, requeued: 0 });
	});

	test("takes a row exactly as the pipeline gives it up", async () => {
		const fake = fakeDeps();
		const id = fake.RawSource.seed(
			row("agent", {
				attempts: MAX_ATTEMPTS - 1,
				processed: false,
				triage: { type: "catalog", kind: "tool" },
			})
		);
		await recordFailure(
			fake.deps,
			{ _id: id, attempts: MAX_ATTEMPTS - 1 },
			NO_NAME
		);
		expect(fake.RawSource.byId(id)?.processed).toBe(true);
		const result = await runRequeueNoName(
			fake.RawSource,
			{ write: true },
			() => undefined
		);
		expect(result.requeued).toBe(1);
	});

	test("leaves every other row alone", async () => {
		const { RawSource, run } = rows(
			row("dead", { triage: { type: "skip", skipReason: "dead link" } }),
			row("other-error", { lastError: "extract: answer unusable" }),
			row("longer-error", { lastError: `${NO_NAME} and more` }),
			row("has-entry", { entryId: "entry1" }),
			row("has-story", { newsId: "news1" }),
			row("merged", { mergedInto: "raw9" }),
			// One failed try of a row that is still in the queue.
			row("waiting", {
				attempts: 1,
				processed: false,
				triage: { type: "catalog" },
			}),
			// Not a row of the bulk pipeline.
			row("legacy", { kind: "github" })
		);
		expect(await run({ write: true })).toEqual({ gaveUp: 0, requeued: 0 });
		expect(RawSource.updates).toEqual([]);
	});

	test("takes the newest rows first, at most --limit", async () => {
		const { ids, RawSource, run } = rows(
			row("older", { sourceDate: new Date("2026-12-01T00:00:00Z") }),
			row("newer", { sourceDate: new Date("2026-12-22T00:00:00Z") })
		);
		expect(await run({ limit: 1, write: true })).toEqual({
			gaveUp: 2,
			requeued: 1,
		});
		expect(RawSource.byId(ids[1])?.processed).toBe(false);
		expect(RawSource.byId(ids[0])).toMatchObject({
			processed: true,
			triage: { type: "skip" },
		});
	});
});
