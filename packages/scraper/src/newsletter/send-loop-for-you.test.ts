import "./select-test-env.ts";
import { describe, expect, it } from "bun:test";
import type { IssueContent } from "@updatenight/types/newsletter";
import { runIssueSend, type SendLoopDeps } from "./send-loop.ts";
import { LOCK_TTL_MS } from "./send-rules.ts";
import {
	KEYS,
	KeyedProvider,
	MemorySendStore,
	newId,
	SETTINGS,
	TestClock,
} from "./send-store.fixtures.ts";

function setup(members: number) {
	const store = new MemorySendStore();
	const issue = store.addIssue("for-you", "sending");
	const readers = Array.from({ length: members }, () =>
		store.addReader({ forYou: true, userId: newId(), weekly: false })
	);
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
		forYou: (pool: IssueContent) =>
			Promise.resolve((userId: string) =>
				Promise.resolve({ ...pool, subject: `Picks of ${userId}` })
			),
	};
	return { clock, deps, issue, provider, readers, store };
}

describe("the For You send", () => {
	it("sends each member their own words, without a web page link", async () => {
		const { deps, issue, provider, readers, store } = setup(2);
		const result = await runIssueSend(issue.id, deps);
		expect(result).toEqual({ outcome: "sent", sent: 2, failed: 0, dropped: 0 });
		for (const reader of readers) {
			const row = store.deliveries.find((d) => d.subscriberId === reader.id);
			const message = provider.delivered.get(row?.id ?? "");
			expect(message?.to).toBe(reader.email);
			expect(message?.subject).toBe(`Picks of ${reader.userId}`);
			expect(message?.html).not.toContain("/newsletter/for-you-");
			expect(message?.headers["List-Unsubscribe-Post"]).toBe(
				"List-Unsubscribe=One-Click"
			);
		}
	});

	it("goes only to members who turned it on", async () => {
		const { deps, issue, provider, store } = setup(1);
		// Off by default, no account, and gone from the list.
		store.addReader({ userId: newId() });
		store.addReader({ forYou: true, userId: null });
		store.addReader({ forYou: true, status: "unsubscribed", userId: newId() });
		await runIssueSend(issue.id, deps);
		expect(provider.delivered.size).toBe(1);
		expect(store.deliveries).toHaveLength(1);
	});

	it("sends nothing to a member with too little that fits", async () => {
		const { deps, issue, provider, store } = setup(0);
		const none = store.addReader({ forYou: true, userId: "nothing-fits" });
		const some = store.addReader({ forYou: true, userId: newId() });
		const result = await runIssueSend(issue.id, {
			...deps,
			forYou: (pool) =>
				Promise.resolve((userId) =>
					Promise.resolve(userId === none.userId ? null : pool)
				),
		});
		expect(result).toEqual({ outcome: "sent", sent: 1, failed: 0, dropped: 1 });
		expect([...provider.delivered.values()].map((mail) => mail.to)).toEqual([
			some.email,
		]);
	});

	it("mails nobody twice after a run died and another took over", async () => {
		const { clock, deps, issue, provider, store } = setup(4);
		let marks = 0;
		const markSent = store.markSent.bind(store);
		store.markSent = (delivery, issueId, input) => {
			marks++;
			return marks === 2
				? Promise.reject(new Error("connection lost"))
				: markSent(delivery, issueId, input);
		};
		expect((await runIssueSend(issue.id, deps)).outcome).toBe("paused");
		store.markSent = markSent;
		clock.advance(LOCK_TTL_MS + 1);
		expect((await runIssueSend(issue.id, deps)).outcome).toBe("sent");
		expect(provider.delivered.size).toBe(4);
		expect(store.deliveries).toHaveLength(4);
		// A finished issue does not start again.
		await runIssueSend(issue.id, deps);
		expect(provider.delivered.size).toBe(4);
	});

	it("mails nobody twice with two workers on the same issue", async () => {
		const { deps, issue, provider } = setup(5);
		await Promise.all([
			runIssueSend(issue.id, deps),
			runIssueSend(issue.id, deps),
		]);
		expect(provider.handovers).toBe(5);
		expect(provider.delivered.size).toBe(5);
	});

	it("waits and queues nobody while the edition is off", async () => {
		const { deps, issue, provider, store } = setup(3);
		const { forYou: _off, ...without } = deps;
		const result = await runIssueSend(issue.id, without);
		expect(result.outcome).toBe("paused");
		expect(provider.handovers).toBe(0);
		expect(store.deliveries).toHaveLength(0);
		expect(store.issue(issue.id).status).toBe("sending");
	});
});
