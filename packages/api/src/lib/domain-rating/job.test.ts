import { describe, expect, it } from "bun:test";
import type { DomainRatingOutcome } from "@updatenight/types/domain-rating";
import { checkDomainRating, runDomainRating, type TeamNotice } from "./job.ts";
import type { RatingAnswer } from "./open-page-rank.ts";
import type { RatingStore } from "./store.ts";

const DOMAIN = "example.com";
const DAY_MS = 86_400_000;
// Noon of 12 December in Singapore.
const START = Date.UTC(2026, 11, 12, 4, 0);

const scored = (score: number): RatingAnswer => ({
	outcome: "stored",
	rating: { asOf: "2026-12-01", rank: 5, referringDomains: 7, score },
});

/** The store in memory, with the rules the unique indexes give. */
function memoryStore() {
	const scores = new Map<string, number>();
	const checks = new Map<string, DomainRatingOutcome | null>();
	const mailed = new Set<string>();
	const store: RatingStore = {
		addScore: (_domain, day, { score }) => {
			const added = !scores.has(day);
			if (added) {
				scores.set(day, score);
			}
			return Promise.resolve(added);
		},
		claimCheck: (_domain, day, _at, again) => {
			const taken = again || !checks.has(day);
			if (taken) {
				checks.set(day, null);
			}
			return Promise.resolve(taken);
		},
		claimHighMail: (_domain, day) => {
			const taken = !mailed.has(day);
			mailed.add(day);
			return Promise.resolve(taken);
		},
		endCheck: (_domain, day, outcome) => {
			checks.set(day, outcome);
			return Promise.resolve();
		},
		highBefore: (_domain, day) => {
			const before = [...scores].filter(([other]) => other < day);
			return Promise.resolve(
				before.length > 0 ? Math.max(...before.map(([, score]) => score)) : null
			);
		},
		releaseHighMail: (_domain, day) => {
			mailed.delete(day);
			return Promise.resolve();
		},
		scoreOn: (_domain, day) => Promise.resolve(scores.get(day) ?? null),
	};
	return { checks, scores, store };
}

function setup({ mailOn = true }: { mailOn?: boolean } = {}) {
	const memory = memoryStore();
	const lines: string[] = [];
	const mails: TeamNotice[] = [];
	const state = { answer: scored(3), asked: 0, mailFails: false, now: START };
	const run = (options?: { again?: boolean }) =>
		runDomainRating(
			{
				domain: DOMAIN,
				log: (line) => lines.push(line),
				mail: mailOn
					? (notice) => {
							if (state.mailFails) {
								return Promise.reject(new Error("mail away"));
							}
							mails.push(notice);
							return Promise.resolve();
						}
					: null,
				now: () => state.now,
				rate: () => {
					state.asked += 1;
					return Promise.resolve(state.answer);
				},
				siteUrl: "https://app.example.com",
				store: memory.store,
			},
			options
		);
	/** The run of a later day with that score. */
	const onDay = async (day: number, score: number) => {
		state.now = START + day * DAY_MS;
		state.answer = scored(score);
		return await run();
	};
	return { ...memory, lines, mails, onDay, run, state };
}

describe("the daily check", () => {
	it("stores one score and asks once, however often it runs", async () => {
		const { run, scores, state } = setup();
		expect(await run()).toEqual({ mailed: false, outcome: "stored" });
		state.answer = scored(9);
		expect(await run()).toEqual({ mailed: false, outcome: "already" });
		expect(await run({ again: true })).toEqual({
			mailed: false,
			outcome: "already",
		});
		expect([...scores]).toEqual([["2026-12-12", 3]]);
		expect(state.asked).toBe(1);
	});

	it("asks once when two servers run it at the same time", async () => {
		const { run, scores, state } = setup();
		const runs = await Promise.all([run(), run()]);
		expect(runs.map((one) => one.outcome).sort()).toEqual([
			"already",
			"stored",
		]);
		expect(state.asked).toBe(1);
		expect(scores.size).toBe(1);
	});

	it("starts a new day at midnight in Singapore", async () => {
		const { run, scores, state } = setup();
		state.now = Date.UTC(2026, 11, 12, 15, 59);
		await run();
		state.now = Date.UTC(2026, 11, 12, 16, 0);
		await run();
		expect([...scores.keys()]).toEqual(["2026-12-12", "2026-12-13"]);
	});

	it("stores no score on a day that failed, and does not ask again by itself", async () => {
		for (const outcome of [
			"address_refused",
			"failed",
			"key_refused",
			"no_score",
			"rate_limited",
		] as const) {
			const { checks, lines, run, scores, state } = setup();
			state.answer = { detail: "the reason", outcome };
			expect(await run()).toEqual({ mailed: false, outcome });
			expect((await run()).outcome).toBe("already");
			expect(scores.size).toBe(0);
			expect(checks.get("2026-12-12")).toBe(outcome);
			expect(state.asked).toBe(1);
			expect(lines).toEqual([
				"no score for example.com on 2026-12-12: the reason",
			]);
			// Asked for by hand, once the key is put right.
			state.answer = scored(3);
			expect((await run({ again: true })).outcome).toBe("stored");
			expect(checks.get("2026-12-12")).toBe("stored");
		}
	});

	it("does nothing without the key", async () => {
		expect(
			await checkDomainRating({ SITE_URL: "https://app.example.com" })
		).toBeNull();
	});
});

describe("the email about a new high", () => {
	it("is not sent for the first score, an equal one or a lower one", async () => {
		const { mails, onDay } = setup();
		await onDay(0, 3);
		await onDay(1, 3);
		await onDay(2, 2.5);
		await onDay(3, 3);
		expect(mails).toEqual([]);
	});

	it("is sent once for a score above every earlier one", async () => {
		const { mails, onDay, run } = setup();
		await onDay(0, 3);
		await onDay(1, 2);
		expect(await onDay(2, 3.42)).toEqual({ mailed: true, outcome: "stored" });
		expect((await run()).mailed).toBe(false);
		expect((await onDay(3, 3.42)).mailed).toBe(false);
		expect(mails).toHaveLength(1);
		expect(mails[0]?.subject).toContain("3.42");
		expect(mails[0]?.text).toContain("before was 3.");
		expect(mails[0]?.text).toContain(
			"https://app.example.com/admin/domain-rating"
		);
	});

	it("is tried again the same day after a send that failed", async () => {
		const { lines, mails, onDay, run, state } = setup();
		await onDay(0, 3);
		state.mailFails = true;
		expect(await onDay(1, 4)).toEqual({ mailed: false, outcome: "stored" });
		expect(lines.at(-1)).toContain("mail away");
		state.mailFails = false;
		expect(await run()).toEqual({ mailed: true, outcome: "already" });
		expect((await run()).mailed).toBe(false);
		expect(mails).toHaveLength(1);
	});

	it("stays unsent while it is switched off", async () => {
		const { mails, onDay } = setup({ mailOn: false });
		await onDay(0, 3);
		expect(await onDay(1, 4)).toEqual({ mailed: false, outcome: "stored" });
		expect(mails).toEqual([]);
	});
});
