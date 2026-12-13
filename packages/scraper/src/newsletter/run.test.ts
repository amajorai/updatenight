import { afterAll, describe, expect, it } from "bun:test";
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeTempFolder } from "@updatenight/config/testing/temp-folder";
import { SEND_SWITCH_OFF } from "./automation.ts";
import { healthHaltReason } from "./send-rules.ts";
import { MemorySendStore, TOKEN_SECRET } from "./send-store.fixtures.ts";

// run.ts reaches the database module through the issue builder; nothing
// here connects (every test passes the in-memory store).
process.env.DATABASE_URL ??= "mongodb://127.0.0.1:1/unused";
process.env.BETTER_AUTH_SECRET ??= "test-only-secret-long-enough-for-the-run";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
const { haltIssue, resumeSends, settleSends, startIssueSend } = await import(
	"./run.ts"
);

const outbox = await mkdtemp(join(tmpdir(), "newsletter-run-test-"));
afterAll(async () => {
	await removeTempFolder(outbox);
});

const OPEN = {
	NODE_ENV: "test",
	NEWSLETTER_SEND_ENABLED: "true",
	NEWSLETTER_PUBLIC_ENABLED: "true",
	NEWSLETTER_TOKEN_SECRET: TOKEN_SECRET,
	NEWSLETTER_PROVIDER: "outbox",
	NEWSLETTER_OUTBOX_DIR: outbox,
};

function setup(readers = 2) {
	const store = new MemorySendStore();
	for (let i = 0; i < readers; i++) {
		store.addReader({});
	}
	const deps = {
		store,
		env: OPEN,
		log: () => undefined,
		sleep: () => Promise.resolve(),
	};
	return { store, deps };
}

describe("startIssueSend", () => {
	it("starts a draft in the background and sends it to the outbox", async () => {
		const { store, deps } = setup(2);
		const issue = store.addIssue();
		expect(await startIssueSend(issue.id, deps)).toEqual({ started: true });
		const [run] = await settleSends();
		expect(run?.outcome).toBe("sent");
		expect(store.issue(issue.id).status).toBe("sent");
		const files = await readdir(outbox);
		for (const row of store.deliveries) {
			expect(files).toContain(`${row.id}.html`);
			expect(files).toContain(`${row.id}.json`);
		}
	});

	it("refuses while the send switch is off, and says so", async () => {
		const { store, deps } = setup();
		const issue = store.addIssue();
		const result = await startIssueSend(issue.id, {
			...deps,
			env: { ...OPEN, NEWSLETTER_SEND_ENABLED: "false" },
		});
		expect(result).toEqual({ started: false, reason: SEND_SWITCH_OFF });
		expect(store.issue(issue.id).status).toBe("draft");
	});

	it("refuses without a provider or a token secret", async () => {
		const { store, deps } = setup();
		const issue = store.addIssue();
		const noKey = await startIssueSend(issue.id, {
			...deps,
			env: { ...OPEN, NEWSLETTER_PROVIDER: "" },
		});
		expect(noKey.reason).toBe("NEWSLETTER_USESEND_API_KEY is not set");
		const noSecret = await startIssueSend(issue.id, {
			...deps,
			env: { ...OPEN, NEWSLETTER_TOKEN_SECRET: "" },
		});
		expect(noSecret.reason).toContain("NEWSLETTER_TOKEN_SECRET");
	});

	it("refuses a sent, a skipped and a missing issue", async () => {
		const { store, deps } = setup();
		const sent = store.addIssue("weekly", "sent");
		const skipped = store.addIssue("daily", "skipped");
		expect((await startIssueSend(sent.id, deps)).reason).toBe(
			"It was sent already"
		);
		expect((await startIssueSend(skipped.id, deps)).reason).toStartWith(
			"It was skipped"
		);
		expect((await startIssueSend("f".repeat(24), deps)).reason).toBe(
			"There is no such issue"
		);
	});

	it("never restarts an issue stopped for the list's health", async () => {
		const { store, deps } = setup();
		const issue = store.addIssue("weekly", "halted");
		store.issue(issue.id).haltReason = healthHaltReason({
			sent: 300,
			bounced: 40,
			complained: 0,
		});
		const result = await startIssueSend(issue.id, deps);
		expect(result.started).toBe(false);
		expect(result.reason).toContain("list's health");
	});

	it("goes on with an issue an admin stopped, from where it was", async () => {
		const { store, deps } = setup(3);
		const issue = store.addIssue();
		store.afterSent = (current) => {
			if (store.issue(current.id).stats.sent === 1) {
				store.haltIssue(current.id, "stopped by an admin");
			}
		};
		await startIssueSend(issue.id, deps);
		await settleSends();
		expect(store.issue(issue.id).status).toBe("halted");
		store.afterSent = null;
		expect(await startIssueSend(issue.id, deps)).toEqual({ started: true });
		await settleSends();
		expect(store.issue(issue.id).status).toBe("sent");
		expect(store.issue(issue.id).stats.sent).toBe(3);
		expect(store.issue(issue.id).stats.recipients).toBe(3);
	});
});

describe("haltIssue", () => {
	it("stops an issue that is going out, and leaves a draft a draft", async () => {
		const { store, deps } = setup();
		const draft = store.addIssue();
		const sending = store.addIssue("daily", "sending");
		expect(await haltIssue(draft.id, "stopped by an admin", deps)).toBe(false);
		expect(store.issue(draft.id).status).toBe("draft");
		expect(await haltIssue(sending.id, "stopped by an admin", deps)).toBe(true);
		expect(store.issue(sending.id).haltReason).toBe("stopped by an admin");
	});
});

describe("resumeSends", () => {
	it("picks up a send nobody holds, and none while the path is closed", async () => {
		const { store, deps } = setup(2);
		const issue = store.addIssue("weekly", "sending");
		const closed = await resumeSends({
			...deps,
			env: { ...OPEN, NEWSLETTER_SEND_ENABLED: "" },
		});
		expect(closed).toEqual([]);
		expect(await resumeSends(deps)).toEqual([issue.id]);
		await settleSends();
		expect(store.issue(issue.id).status).toBe("sent");
	});
});
