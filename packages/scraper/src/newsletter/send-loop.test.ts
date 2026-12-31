import "./select-test-env.ts";
import { describe, expect, it } from "bun:test";
import { verifyNewsletterToken } from "@updatenight/db/newsletter-tokens";
import {
	type NewsletterProvider,
	ProviderAnswerLostError,
	ProviderDuplicateError,
	ProviderKeyError,
	ProviderRejectError,
	ProviderUnavailableError,
} from "./provider.ts";
import { runIssueSend, type SendLoopDeps } from "./send-loop.ts";
import {
	HEALTH_MIN_SENT,
	LOCK_TTL_MS,
	MAX_REFUSED_IN_A_ROW,
	MAX_UNAVAILABLE_IN_A_ROW,
	mayRestartHalted,
} from "./send-rules.ts";
import {
	KEYS,
	KeyedProvider,
	MemorySendStore,
	SETTINGS,
	TestClock,
} from "./send-store.fixtures.ts";

const LINK_TOKEN_RE = /\/api\/newsletter\/c\/([^"\s<>]+)/g;
const PIXEL_RE = /\/api\/newsletter\/o\/([^"\s]+)\.gif/;

function setup(readerCount = 3) {
	const store = new MemorySendStore();
	const issue = store.addIssue("weekly", "sending");
	for (let i = 0; i < readerCount; i++) {
		store.addReader({});
	}
	const provider = new KeyedProvider();
	const clock = new TestClock();
	const logs: string[] = [];
	const deps: SendLoopDeps = {
		store,
		provider,
		keys: KEYS,
		settings: SETTINGS,
		clock: clock.now,
		sleep: clock.sleep,
		log: (line) => logs.push(line),
	};
	return { store, issue, provider, clock, deps, logs };
}

describe("runIssueSend", () => {
	it("sends each reader one email, freezes the recipients and finishes", async () => {
		const { store, issue, provider, deps, logs } = setup(3);
		const result = await runIssueSend(issue.id, deps);
		expect(result).toEqual({ outcome: "sent", sent: 3, failed: 0, dropped: 0 });
		expect(store.issue(issue.id).status).toBe("sent");
		expect(store.issue(issue.id).stats.recipients).toBe(3);
		expect(store.issue(issue.id).stats.sent).toBe(3);
		expect(store.issue(issue.id).lockUntil).toBeNull();
		expect(provider.delivered.size).toBe(3);
		expect(store.deliveries.every((row) => row.status === "sent")).toBe(true);
		// The log names the issue and counts, never an address.
		expect(logs.join("\n")).not.toContain("@");
	});

	it("gives each email its reader's own links, headers and key", async () => {
		const { store, issue, provider, deps } = setup(1);
		await runIssueSend(issue.id, deps);
		const [delivery] = store.deliveries;
		const message = provider.delivered.get(delivery?.id ?? "");
		expect(message?.to).toBe(store.readers[0]?.email);
		expect(message?.from).toBe(SETTINGS.from);
		expect(message?.replyTo).toBe(SETTINGS.replyTo);
		expect(message?.subject).toBe(issue.content.subject);
		expect(message?.headers["List-Unsubscribe-Post"]).toBe(
			"List-Unsubscribe=One-Click"
		);
		expect(message?.headers["List-Unsubscribe"]).toStartWith(
			`<${SETTINGS.apiUrl}/api/newsletter/u/`
		);
		const pixel = PIXEL_RE.exec(message?.html ?? "")?.[1];
		const open = verifyNewsletterToken(KEYS, pixel, "open", new Date());
		expect(open.ok && open.claims.id).toBe(delivery?.id ?? "");
		const clicks = [...(message?.html ?? "").matchAll(LINK_TOKEN_RE)];
		expect(clicks.length).toBeGreaterThan(0);
		for (const [, token] of clicks) {
			const click = verifyNewsletterToken(KEYS, token, "click", new Date());
			expect(click.ok && click.claims.id).toBe(delivery?.id ?? "");
		}
	});

	it("keeps the rate of the settings", async () => {
		const { issue, clock, deps } = setup(5);
		await runIssueSend(issue.id, {
			...deps,
			settings: { ...SETTINGS, sendPerSecond: 2 },
		});
		// Five handovers at two a second: four waits of half a second.
		expect(clock.sleeps).toEqual([500, 500, 500, 500]);
	});

	it("never mails a reader twice after a run died mid-send", async () => {
		const { store, issue, provider, clock, deps } = setup(4);
		// The second handover succeeds at the provider, then the database
		// write fails: the run dies with that row still queued and claimed.
		let marks = 0;
		const markSent = store.markSent.bind(store);
		store.markSent = (delivery, issueId, input) => {
			marks++;
			if (marks === 2) {
				return Promise.reject(new Error("connection lost"));
			}
			return markSent(delivery, issueId, input);
		};
		const first = await runIssueSend(issue.id, deps);
		expect(first.outcome).toBe("paused");
		expect(first.sent).toBe(1);
		store.markSent = markSent;
		// The restart comes once the dead run's claim is old.
		clock.advance(LOCK_TTL_MS + 1);
		const second = await runIssueSend(issue.id, deps);
		expect(second.outcome).toBe("sent");
		expect(store.issue(issue.id).stats.recipients).toBe(4);
		expect(store.deliveries).toHaveLength(4);
		expect(store.deliveries.every((row) => row.status === "sent")).toBe(true);
		// Five requests, but the repeated one had the same key: four emails.
		expect(provider.handovers).toBe(5);
		expect(provider.delivered.size).toBe(4);
	});

	it("ends after the email in hand when the server stops, and goes on later", async () => {
		const { store, issue, provider, deps } = setup(3);
		let stopping = false;
		// The stop comes between the handover and the answer on the row.
		const markSent = store.markSent.bind(store);
		store.markSent = (...input) => {
			stopping = true;
			return markSent(...input);
		};
		const first = await runIssueSend(issue.id, {
			...deps,
			stopping: () => stopping,
		});
		expect(first).toEqual({
			outcome: "paused",
			sent: 1,
			failed: 0,
			dropped: 0,
		});
		expect(store.issue(issue.id).stats.sent).toBe(1);
		// The lock is free, so the new server goes on at once.
		expect(store.issue(issue.id).lockUntil).toBeNull();
		const second = await runIssueSend(issue.id, deps);
		expect(second).toEqual({ outcome: "sent", sent: 2, failed: 0, dropped: 0 });
		expect(provider.handovers).toBe(3);
		expect(provider.delivered.size).toBe(3);
	});

	it("waits for rows a dead run claimed a moment ago", async () => {
		const { store, issue, deps } = setup(2);
		await store.queueDeliveries(issue.id, [
			{ id: store.readers[0]?.id ?? "", email: "a@example.com", userId: null },
		]);
		await store.setRecipients(issue.id, 1);
		const row = store.deliveries[0];
		if (row) {
			row.claimedAt = deps.clock();
		}
		const result = await runIssueSend(issue.id, deps);
		expect(result.outcome).toBe("paused");
		expect(result.sent).toBe(0);
		expect(store.issue(issue.id).status).toBe("sending");
		expect(store.issue(issue.id).lockUntil).toBeNull();
	});

	it("does not queue the list again when a run goes on", async () => {
		const { store, issue, deps } = setup(2);
		await store.setRecipients(issue.id, 5);
		store.addReader({});
		const result = await runIssueSend(issue.id, deps);
		// The recipients were frozen before: no new rows, nothing to send.
		expect(result).toEqual({ outcome: "sent", sent: 0, failed: 0, dropped: 0 });
	});

	it("leaves out a reader who unsubscribed after the start", async () => {
		const { store, issue, provider, deps } = setup(3);
		const leaver = store.readers[1];
		store.afterSent = () => {
			if (leaver) {
				leaver.status = "unsubscribed";
			}
		};
		const result = await runIssueSend(issue.id, deps);
		expect(result).toEqual({ outcome: "sent", sent: 2, failed: 0, dropped: 1 });
		expect(store.issue(issue.id).stats.recipients).toBe(3);
		expect([...provider.delivered.values()].map((m) => m.to)).not.toContain(
			leaver?.email
		);
	});

	it("halts when bounces pass 5 percent after the first 200 emails", async () => {
		const { store, issue, provider, deps } = setup(HEALTH_MIN_SENT + 20);
		// Every tenth email bounces: 10 percent.
		store.afterSent = (current) => {
			const stats = store.issue(current.id).stats;
			if (stats.sent % 10 === 0) {
				stats.bounced++;
			}
		};
		const result = await runIssueSend(issue.id, deps);
		expect(result.outcome).toBe("halted");
		expect(result.sent).toBe(HEALTH_MIN_SENT);
		expect(provider.delivered.size).toBe(HEALTH_MIN_SENT);
		expect(store.issue(issue.id).status).toBe("halted");
		expect(store.issue(issue.id).haltReason).toStartWith(
			"Bounces passed 5 percent"
		);
	});

	it("halts on complaints over 0.3 percent", async () => {
		const { store, issue, deps } = setup(HEALTH_MIN_SENT + 5);
		store.afterSent = (current) => {
			const stats = store.issue(current.id).stats;
			if (stats.sent === 50 || stats.sent === 100) {
				stats.complained++;
			}
		};
		const result = await runIssueSend(issue.id, deps);
		expect(result.outcome).toBe("halted");
		expect(store.issue(issue.id).haltReason).toStartWith("Spam complaints");
	});

	it("halts at once when the provider refuses the key", async () => {
		const { store, issue, provider, deps } = setup(3);
		provider.failures.push(
			new ProviderKeyError(
				"useSend refused the key or the sending domain (403)"
			)
		);
		const result = await runIssueSend(issue.id, deps);
		expect(result.outcome).toBe("halted");
		expect(store.issue(issue.id).haltReason).toContain("refused the key");
		// The reader's row stays queued for when the key is fixed.
		expect(
			store.deliveries.filter((row) => row.status === "queued")
		).toHaveLength(3);
		expect(store.deliveries.every((row) => row.claimedAt === null)).toBe(true);
	});

	it("stops between two emails when an admin halts the issue", async () => {
		const { store, issue, provider, deps } = setup(5);
		store.afterSent = (current) => {
			if (store.issue(current.id).stats.sent === 2) {
				store.haltIssue(current.id, "stopped by an admin");
			}
		};
		const result = await runIssueSend(issue.id, deps);
		expect(result.outcome).toBe("lost");
		expect(provider.delivered.size).toBe(2);
		expect(store.issue(issue.id).status).toBe("halted");
	});

	it("marks one refused email failed and goes on", async () => {
		const { store, issue, deps, provider } = setup(3);
		provider.failures.push(
			new ProviderRejectError("useSend answered 400 (BAD_REQUEST)")
		);
		const result = await runIssueSend(issue.id, deps);
		expect(result).toEqual({ outcome: "sent", sent: 2, failed: 1, dropped: 0 });
		expect(store.issue(issue.id).stats.failed).toBe(1);
		expect(
			store.deliveries.find((row) => row.status === "failed")?.error
		).toContain("BAD_REQUEST");
	});

	it("stops the issue when the provider refuses every email", async () => {
		// useSend refuses every email the same way when the sending setup is wrong.
		const { store, issue, deps, provider } = setup(12);
		for (let i = 0; i < 12; i++) {
			provider.failures.push(
				new ProviderRejectError("useSend answered 400 (BAD_REQUEST)")
			);
		}
		const result = await runIssueSend(issue.id, deps);
		expect(result).toEqual({
			outcome: "halted",
			sent: 0,
			failed: MAX_REFUSED_IN_A_ROW - 1,
			dropped: 0,
		});
		const reason = store.issue(issue.id).haltReason;
		expect(reason).toStartWith("The email provider refused every email");
		expect(reason).toContain("BAD_REQUEST");
		// An admin can start it again once the sender is fixed, and the
		// readers who were not tried yet still get it.
		expect(mayRestartHalted(reason)).toBe(true);
		expect(
			store.deliveries.filter((row) => row.status === "queued")
		).toHaveLength(12 - (MAX_REFUSED_IN_A_ROW - 1));
		expect(store.deliveries.every((row) => row.claimedAt === null)).toBe(true);
	});

	it("goes on when fewer emails in a row are refused", async () => {
		const { issue, deps, provider } = setup(12);
		const refused = () =>
			new ProviderRejectError("useSend answered 400 (BAD_REQUEST)");
		provider.failures.push(refused(), refused(), refused(), refused());
		const result = await runIssueSend(issue.id, deps);
		expect(result).toEqual({ outcome: "sent", sent: 8, failed: 4, dropped: 0 });
	});

	it("counts an email the provider already had as sent, without sending it", async () => {
		const { store, issue, deps, provider } = setup(1);
		provider.failures.push(new ProviderDuplicateError());
		const result = await runIssueSend(issue.id, deps);
		expect(result.sent).toBe(1);
		expect(store.deliveries[0]?.status).toBe("sent");
		expect(store.deliveries[0]?.providerId).toBeNull();
	});

	it("tries again after a failure to reach the provider, then pauses", async () => {
		const { store, issue, deps, provider, clock } = setup(2);
		provider.failures.push(new ProviderUnavailableError("down"));
		const once = await runIssueSend(issue.id, deps);
		expect(once).toEqual({ outcome: "sent", sent: 2, failed: 0, dropped: 0 });
		expect(clock.sleeps).toContain(5000);

		const second = setup(2);
		for (let i = 0; i < MAX_UNAVAILABLE_IN_A_ROW; i++) {
			second.provider.failures.push(new ProviderUnavailableError("down"));
		}
		const paused = await runIssueSend(second.issue.id, second.deps);
		expect(paused.outcome).toBe("paused");
		expect(second.store.issue(second.issue.id).status).toBe("sending");
		expect(second.store.issue(second.issue.id).lockUntil).toBeNull();
		expect(
			second.store.deliveries.every((row) => row.status === "queued")
		).toBe(true);
		expect(store.issue(issue.id).status).toBe("sent");
	});

	it("tries an email whose answer was lost again under the same key", async () => {
		const { store, issue, deps } = setup(1);
		// What useSend does: it took the first request, the answer was lost,
		// and it answers the second request with the same key 409.
		const keys: string[] = [];
		const lossy: NewsletterProvider = {
			name: "lossy",
			send(message) {
				keys.push(message.idempotencyKey);
				return Promise.reject(
					keys.length === 1
						? new ProviderAnswerLostError("useSend did not answer in time")
						: new ProviderDuplicateError()
				);
			},
		};
		const result = await runIssueSend(issue.id, { ...deps, provider: lossy });
		expect(result).toEqual({ outcome: "sent", sent: 1, failed: 0, dropped: 0 });
		const [delivery] = store.deliveries;
		// One key for both requests, so the reader gets one email.
		expect(keys).toEqual([delivery?.id ?? "", delivery?.id ?? ""]);
		expect(delivery?.status).toBe("sent");
		expect(store.issue(issue.id).status).toBe("sent");
	});

	it("does nothing while another run holds the issue", async () => {
		const { store, issue, deps, provider, clock } = setup(2);
		await store.lockIssue(
			issue.id,
			clock.now(),
			new Date(clock.now().getTime() + LOCK_TTL_MS)
		);
		const result = await runIssueSend(issue.id, deps);
		expect(result.outcome).toBe("busy");
		expect(provider.handovers).toBe(0);
	});

	it("does nothing for an issue that is not going out", async () => {
		const { store, deps } = setup(2);
		const draft = store.addIssue("weekly", "draft");
		expect((await runIssueSend(draft.id, deps)).outcome).toBe("missing");
		expect((await runIssueSend("0".repeat(24), deps)).outcome).toBe("missing");
	});

	it("halts when the email cannot be made", async () => {
		const { store, issue, deps } = setup(2);
		const broken = { ...deps, keys: { current: "short" } };
		const result = await runIssueSend(issue.id, broken);
		expect(result.outcome).toBe("halted");
		expect(store.issue(issue.id).haltReason).toStartWith(
			"The email could not be made"
		);
		expect(store.deliveries.every((row) => row.status === "queued")).toBe(true);
	});
});
