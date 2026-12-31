import { describe, expect, it } from "bun:test";
import { DAY_MS, HOUR_MS } from "./config.ts";
import type { OutreachDirectory } from "./directory.ts";
import {
	FIXED_NOW,
	newTarget,
	OPT_OUT_TEST_ENV,
	recordingProvider,
	sendDeps,
	USESEND_TEST_ENV,
} from "./memory-fixtures.ts";
import { runSendTick } from "./run-send.ts";
import { type OutgoingEmail, UseSendError } from "./usesend.ts";

const ENV = {
	...USESEND_TEST_ENV,
	...OPT_OUT_TEST_ENV,
	OUTREACH_SENDING_APPROVED: "true",
};
const DOMAIN = "one.dev";
const SOON = new Date(FIXED_NOW.getTime() + HOUR_MS / 2);
const NEXT_DAY = new Date(FIXED_NOW.getTime() + DAY_MS);

/**
 * One queued project and a useSend that gives these answers in turn; an
 * error in the list is what the call throws.
 */
async function outreach(answers: (Error | "ok")[]) {
	let now = FIXED_NOW;
	const asked: OutgoingEmail[] = [];
	const { deps, memory } = sendDeps(ENV, {
		directory: {
			isListed: () => Promise.resolve(false),
		} as unknown as OutreachDirectory,
		mx: () => Promise.resolve([{ exchange: "mx.example", priority: 1 }]),
		now: () => now,
		pages: { read: () => Promise.resolve("<p>ok</p>") },
		provider: {
			...recordingProvider(),
			send(email) {
				asked.push(email);
				const answer = answers[asked.length - 1] ?? "ok";
				return answer === "ok"
					? Promise.resolve({ providerId: `p-${asked.length}` })
					: Promise.reject(answer);
			},
		},
	});
	await memory.store.updateState({ sendingEnabled: true });
	await memory.store.insertTarget({
		...newTarget(`hello@${DOMAIN}`),
		categoryUrl: "https://updatenight.com/libraries/developer-tools",
		greeting: "there",
		region: "asia",
	});
	return {
		asked,
		memory,
		target: () => memory.targets[0],
		tick(at: Date) {
			now = at;
			return runSendTick(deps);
		},
	};
}

describe("an outreach email useSend did not answer", () => {
	it("is asked again with the same key, and is written once", async () => {
		const run = await outreach([new Error("The operation timed out")]);

		expect((await run.tick(FIXED_NOW)).sent).toBe(false);
		expect(run.target()).toMatchObject({
			askedAt: FIXED_NOW,
			status: "queued",
		});
		expect((await run.tick(SOON)).sent).toBe(true);

		const keys = new Set(run.asked.map((email) => email.idempotencyKey));
		expect(run.asked).toHaveLength(2);
		expect(keys.size).toBe(1);
		expect(run.target()).toMatchObject({ askedAt: null, status: "contacted" });
		expect(run.memory.messages).toHaveLength(1);
	});

	it("counts as sent when useSend already has this key", async () => {
		const run = await outreach([
			new Error("The operation timed out"),
			new UseSendError(409, "NOT_UNIQUE", "Key used with another payload"),
		]);
		await run.tick(FIXED_NOW);
		await run.tick(SOON);

		expect(run.target()).toMatchObject({
			firstSentAt: FIXED_NOW,
			status: "done",
		});
		expect(run.memory.messages).toMatchObject([
			{ providerId: null, sentAt: FIXED_NOW, status: "sent" },
		]);
		const { store } = run.memory;
		expect(await store.domainContactedSince(DOMAIN, FIXED_NOW)).toBe(true);
	});

	it("is not asked again once useSend may have forgotten the key", async () => {
		const run = await outreach([new Error("The operation timed out")]);
		await run.tick(FIXED_NOW);
		expect((await run.tick(NEXT_DAY)).sent).toBe(false);

		expect(run.asked).toHaveLength(1);
		expect(run.target()).toMatchObject({ askedAt: null, status: "done" });
		expect(run.memory.messages).toMatchObject([
			{ kind: "first", sentAt: FIXED_NOW, status: "sent" },
		]);
	});

	it("is not rejected, so the address can not be added again", async () => {
		const run = await outreach([new Error("The operation timed out")]);
		await run.tick(FIXED_NOW);
		await run.memory.store.updateState({ excludedDomains: [DOMAIN] });
		await run.tick(SOON);

		expect(run.asked).toHaveLength(1);
		expect(run.target()?.status).toBe("done");
	});

	it("waits while useSend still works on the first call", async () => {
		const run = await outreach([
			new Error("The operation timed out"),
			new UseSendError(409, "NOT_UNIQUE", "Request is in progress"),
		]);
		await run.tick(FIXED_NOW);
		await run.tick(SOON);

		expect(run.target()).toMatchObject({
			askedAt: FIXED_NOW,
			status: "queued",
		});
		expect(run.memory.messages).toEqual([]);
	});

	it("is not open after a clear no", async () => {
		const run = await outreach([
			new UseSendError(429, "RATE_LIMITED", "Too many"),
		]);
		await run.tick(FIXED_NOW);
		expect(run.target()).toMatchObject({ askedAt: null, status: "queued" });

		expect((await run.tick(NEXT_DAY)).sent).toBe(true);
		expect(run.asked).toHaveLength(2);
	});
});
