import { describe, expect, test } from "bun:test";
import { chunk, runPool } from "./run-pool.ts";

class LimitError extends Error {}

const isLimit = (error: unknown) => error instanceof LimitError;

/** A promise the test settles by hand, so lanes interleave without timers. */
function gate() {
	let open: () => void = () => undefined;
	const promise = new Promise<void>((resolve) => {
		open = resolve;
	});
	return { open, promise };
}

describe("runPool", () => {
	test("never has more than the given number of calls in flight", async () => {
		let active = 0;
		let peak = 0;
		const seen: number[] = [];
		await runPool(
			[1, 2, 3, 4, 5, 6, 7],
			3,
			async (item, index) => {
				active++;
				peak = Math.max(peak, active);
				await Promise.resolve();
				await Promise.resolve();
				seen.push(item * 10 + index);
				active--;
			},
			isLimit
		);
		expect(peak).toBe(3);
		expect(seen.sort((a, b) => a - b)).toEqual([10, 21, 32, 43, 54, 65, 76]);
	});

	test("runs nothing for an empty list and one lane for a concurrency below 1", async () => {
		let calls = 0;
		await runPool(
			[],
			4,
			() => {
				calls++;
				return Promise.resolve();
			},
			isLimit
		);
		expect(calls).toBe(0);

		let active = 0;
		let peak = 0;
		await runPool(
			["a", "b", "c"],
			0,
			async () => {
				active++;
				peak = Math.max(peak, active);
				await Promise.resolve();
				active--;
			},
			isLimit
		);
		expect(peak).toBe(1);
	});

	test("a fatal error starts no new work, lets in-flight work finish and is rethrown", async () => {
		const slow = gate();
		const started: string[] = [];
		const finished: string[] = [];
		const limit = new LimitError("limit");
		const run = runPool(
			["slow", "fatal", "later-1", "later-2"],
			2,
			async (item) => {
				started.push(item);
				if (item === "slow") {
					await slow.promise;
				}
				if (item === "fatal") {
					throw limit;
				}
				finished.push(item);
			},
			isLimit
		);
		// Let the fatal lane settle before the slow one is released.
		await Promise.resolve();
		await Promise.resolve();
		slow.open();
		await expect(run).rejects.toBe(limit);
		expect(started).toEqual(["slow", "fatal"]);
		expect(finished).toEqual(["slow"]);
	});

	test("a non fatal error is thrown as it is", async () => {
		const broken = new Error("broken row");
		await expect(
			runPool(
				[1],
				2,
				() => {
					throw broken;
				},
				isLimit
			)
		).rejects.toBe(broken);
	});
});

describe("chunk", () => {
	test("splits into pieces of the given size with a shorter last piece", () => {
		expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
		expect(chunk([1, 2], 5)).toEqual([[1, 2]]);
		expect(chunk([], 3)).toEqual([]);
	});
});
