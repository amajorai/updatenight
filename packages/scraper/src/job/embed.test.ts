import { expect, test } from "bun:test";
import { type BackfillAnswer, readAnswer, runEmbed } from "./embed.ts";

const ANSWER: BackfillAnswer = {
	embedded: 3,
	failed: 0,
	lastError: null,
	total: 3,
};

function fake(answers: (BackfillAnswer | null)[], writes: boolean[] = []) {
	const calls: string[] = [];
	return {
		calls,
		deps: {
			backfill: () => {
				calls.push("backfill");
				return Promise.resolve(answers.shift() ?? null);
			},
			log: () => undefined,
			sleep: () => {
				calls.push("sleep");
				return Promise.resolve();
			},
			writing: () => Promise.resolve(writes.shift() ?? false),
		},
	};
}

test("asks once when the server answers", async () => {
	const { calls, deps } = fake([ANSWER]);
	await runEmbed(deps);
	expect(calls).toEqual(["backfill"]);
});

test("waits for a backfill that still writes, then asks again", async () => {
	const { calls, deps } = fake([null, ANSWER], [false, true, false]);
	await runEmbed(deps);
	expect(calls).toEqual(["backfill", "sleep", "sleep", "backfill"]);
});

test("fails when an entry got no vectors or nobody answers", async () => {
	const failed = { ...ANSWER, failed: 1, lastError: "quota" };
	await expect(runEmbed(fake([failed]).deps)).rejects.toThrow("quota");
	await expect(runEmbed(fake([]).deps)).rejects.toThrow("5 attempts");
});

test("an error status is a failure", async () => {
	await expect(readAnswer(new Response("no", { status: 401 }))).rejects.toThrow(
		"401"
	);
});
