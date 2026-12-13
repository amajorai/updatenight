// A row whose first try got no answer is tried again only within 23 hours
// (send-rules.ts UNANSWERED_RETRY_MS): useSend keeps its idempotency key for
// 24 hours, so a later try could deliver the email twice.
import "./select-test-env.ts";
import { describe, expect, it } from "bun:test";
import { UNANSWERED_LEFT_OUT_REASON } from "@updatenight/types/newsletter";
import { ProviderAnswerLostError, ProviderKeyError } from "./provider.ts";
import { runIssueSend, type SendLoopDeps } from "./send-loop.ts";
import { MAX_UNAVAILABLE_IN_A_ROW, UNANSWERED_RETRY_MS } from "./send-rules.ts";
import {
	KEYS,
	KeyedProvider,
	MemorySendStore,
	SETTINGS,
	TestClock,
} from "./send-store.fixtures.ts";

const HOUR_MS = 60 * 60 * 1000;

function setup() {
	const store = new MemorySendStore();
	const issue = store.addIssue("weekly", "sending");
	store.addReader({});
	const provider = new KeyedProvider();
	const clock = new TestClock();
	const deps: SendLoopDeps = {
		store,
		provider,
		keys: KEYS,
		settings: SETTINGS,
		clock: clock.now,
		sleep: clock.sleep,
		log: () => undefined,
	};
	return { store, issue, provider, clock, deps };
}

/** A first run whose every handover gets no answer: it pauses. */
async function unansweredRun(context: ReturnType<typeof setup>) {
	const { clock, deps, issue, provider, store } = context;
	const firstTry = clock.now();
	for (let i = 0; i < MAX_UNAVAILABLE_IN_A_ROW; i++) {
		provider.failures.push(new ProviderAnswerLostError("no answer"));
	}
	expect((await runIssueSend(issue.id, deps)).outcome).toBe("paused");
	const [row] = store.deliveries;
	expect(row?.status).toBe("queued");
	// The earliest try is kept, not the last of the run's retries.
	expect(row?.triedAt).toEqual(firstTry);
	return firstTry;
}

describe("a row with no answer", () => {
	it("is left out 23 hours after its first try, counted with its reason", async () => {
		const context = setup();
		const { clock, deps, issue, provider, store } = context;
		const firstTry = await unansweredRun(context);
		clock.advance(
			firstTry.getTime() + UNANSWERED_RETRY_MS - clock.now().getTime()
		);
		const handovers = provider.handovers;
		const result = await runIssueSend(issue.id, deps);
		expect(result).toEqual({ outcome: "sent", sent: 0, failed: 0, dropped: 1 });
		expect(provider.handovers).toBe(handovers);
		expect(store.deliveries[0]).toMatchObject({
			status: "left-out",
			error: UNANSWERED_LEFT_OUT_REASON,
		});
		expect(store.issue(issue.id).stats.leftOut).toBe(1);
		expect(store.issue(issue.id).status).toBe("sent");
	});

	it("is tried again with the same key within 23 hours", async () => {
		const context = setup();
		const { clock, deps, issue, provider, store } = context;
		await unansweredRun(context);
		clock.advance(22 * HOUR_MS);
		const result = await runIssueSend(issue.id, deps);
		expect(result).toEqual({ outcome: "sent", sent: 1, failed: 0, dropped: 0 });
		expect(provider.delivered.size).toBe(1);
		expect(provider.delivered.has(store.deliveries[0]?.id ?? "")).toBe(true);
		expect(store.issue(issue.id).stats.leftOut).toBe(0);
	});

	it("counts the claim of a run that died as a try", async () => {
		const { clock, deps, issue, provider, store } = setup();
		await store.queueDeliveries(issue.id, [
			{ id: store.readers[0]?.id ?? "", email: "x", userId: null },
		]);
		await store.setRecipients(issue.id, 1);
		const [row] = store.deliveries;
		if (!row) {
			throw new Error("no row");
		}
		// A run claimed the row, may have handed it over, and died.
		row.claimedAt = clock.now();
		clock.advance(UNANSWERED_RETRY_MS + HOUR_MS);
		const result = await runIssueSend(issue.id, deps);
		expect(result.dropped).toBe(1);
		expect(provider.handovers).toBe(0);
		expect(row.status).toBe("left-out");
		expect(store.issue(issue.id).stats.leftOut).toBe(1);
	});

	it("does not count a try the provider refused", async () => {
		const { clock, deps, issue, provider, store } = setup();
		provider.failures.push(new ProviderKeyError("invalid_api_key"));
		expect((await runIssueSend(issue.id, deps)).outcome).toBe("halted");
		expect(store.deliveries[0]?.triedAt ?? null).toBeNull();
		// The key is fixed two days later and the send goes on.
		clock.advance(48 * HOUR_MS);
		expect(await store.beginSend(issue.id, "halted")).toBe(true);
		const result = await runIssueSend(issue.id, deps);
		expect(result).toEqual({ outcome: "sent", sent: 1, failed: 0, dropped: 0 });
		expect(store.issue(issue.id).stats.leftOut).toBe(0);
	});
});
