/**
 * Mail to readers needs both switches, NEWSLETTER_SEND_ENABLED and
 * NEWSLETTER_PUBLIC_ENABLED: its view in browser, settings and confirm links
 * open public pages that answer 404 while the public switch is off. The
 * digests, a send an admin starts, a send a restart left behind and the
 * confirmation emails of imports wait for both. A test email goes out in all
 * four combinations.
 */
import "./select-test-env.ts";
import { afterAll, describe, expect, it } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeTempFolder } from "@updatenight/config/testing/temp-folder";
import type { NewsletterKind } from "@updatenight/types/newsletter";
import {
	newsletterAutomation,
	PUBLIC_SWITCH_OFF,
	SEND_SWITCH_OFF,
	sendBlockers,
} from "./automation.ts";
import {
	KeyedProvider,
	MemorySendStore,
	TOKEN_SECRET,
} from "./send-store.fixtures.ts";
import { sendIssueTest } from "./test-send.ts";
import { runNewsletterTick, type TickDeps, type TickIssue } from "./tick.ts";

// run.ts reaches the database module through the issue builder; nothing
// here connects (every call passes the in-memory store).
process.env.DATABASE_URL ??= "mongodb://127.0.0.1:1/unused";
process.env.BETTER_AUTH_SECRET ??= "test-only-secret-long-enough-for-the-run";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
const { resumeSends, settleSends, startIssueSend } = await import("./run.ts");

const outbox = await mkdtemp(join(tmpdir(), "newsletter-switches-test-"));
afterAll(async () => {
	await removeTempFolder(outbox);
});

const BASE = {
	NODE_ENV: "test",
	NEWSLETTER_ENABLED: "true",
	NEWSLETTER_TOKEN_SECRET: TOKEN_SECRET,
	NEWSLETTER_PROVIDER: "outbox",
	NEWSLETTER_OUTBOX_DIR: outbox,
};

/** The four combinations of the two switches, and what each must block. */
const COMBINATIONS = [
	{
		send: false,
		public: false,
		blockers: [SEND_SWITCH_OFF, PUBLIC_SWITCH_OFF],
	},
	{ send: true, public: false, blockers: [PUBLIC_SWITCH_OFF] },
	{ send: false, public: true, blockers: [SEND_SWITCH_OFF] },
	{ send: true, public: true, blockers: [] },
] as const;

function envOf(combination: { public: boolean; send: boolean }) {
	return {
		...BASE,
		NEWSLETTER_SEND_ENABLED: combination.send ? "true" : "false",
		...(combination.public ? { NEWSLETTER_PUBLIC_ENABLED: "true" } : {}),
	};
}

const name = (combination: { public: boolean; send: boolean }) =>
	`send ${combination.send ? "on" : "off"}, public ${combination.public ? "on" : "off"}`;

/** Saturday 5 Dec 2026 in Singapore, five minutes after the weekly is due. */
const WEEKLY_DUE = new Date(Date.UTC(2026, 11, 5, 2, 5));

function tickDeps() {
	const issues = new Map<string, TickIssue>();
	const calls = { started: 0, resumed: 0, confirmations: 0 };
	const deps: TickDeps = {
		build: (input) => {
			const key = `${input.period.kind}:${input.period.periodKey}`;
			issues.set(key, { id: `id-${input.period.slug}`, status: "draft" });
			return Promise.resolve({
				issueId: `id-${input.period.slug}`,
				status: "made",
			});
		},
		confirmImports: () => {
			calls.confirmations++;
			return Promise.resolve(1);
		},
		findIssue: (kind: NewsletterKind, periodKey: string) =>
			Promise.resolve(issues.get(`${kind}:${periodKey}`) ?? null),
		start: () => {
			calls.started++;
			return Promise.resolve({ started: true });
		},
		resume: () => {
			calls.resumed++;
			return Promise.resolve([]);
		},
		log: () => undefined,
	};
	return { deps, calls, issues };
}

describe("the two switches of reader mail", () => {
	for (const combination of COMBINATIONS) {
		const open = combination.blockers.length === 0;

		it(`${name(combination)}: blockers name what is off`, () => {
			const env = envOf(combination);
			expect(sendBlockers(env)).toEqual([...combination.blockers]);
			const automation = newsletterAutomation(env);
			expect(automation.sendBlockedBy).toEqual([...combination.blockers]);
			expect(automation.publicEnabled).toBe(combination.public);
		});

		it(`${name(combination)}: the tick ${open ? "sends" : "only makes drafts"}`, async () => {
			const { deps, calls, issues } = tickDeps();
			const report = await runNewsletterTick(
				WEEKLY_DUE,
				envOf(combination),
				deps
			);
			// The due draft is made either way, so an admin can read it.
			expect(report.made).toContain("weekly-2026-12-05");
			expect(issues.get("weekly:2026-12-05")?.status).toBe("draft");
			expect(calls).toEqual(
				open
					? { started: 1, resumed: 1, confirmations: 1 }
					: { started: 0, resumed: 0, confirmations: 0 }
			);
		});

		it(`${name(combination)}: an admin's send ${open ? "starts" : "waits"}`, async () => {
			const store = new MemorySendStore();
			store.addReader({});
			const deps = {
				store,
				env: envOf(combination),
				log: () => undefined,
				sleep: () => Promise.resolve(),
			};
			const draft = store.addIssue();
			const paused = store.addIssue("daily", "sending");
			const started = await startIssueSend(draft.id, deps);
			const resumed = await resumeSends(deps);
			await settleSends();
			if (open) {
				expect(started).toEqual({ started: true });
				expect(resumed).toEqual([paused.id]);
				expect(store.deliveries.length).toBeGreaterThan(0);
			} else {
				expect(started).toEqual({
					started: false,
					reason: combination.blockers.join("; "),
				});
				expect(resumed).toEqual([]);
				expect(store.issue(draft.id).status).toBe("draft");
				expect(store.issue(paused.id).status).toBe("sending");
				expect(store.deliveries).toHaveLength(0);
			}
		});

		it(`${name(combination)}: a test email goes out`, async () => {
			const store = new MemorySendStore();
			const issue = store.addIssue();
			const provider = new KeyedProvider();
			const answer = await sendIssueTest(issue.id, "owner@example.com", {
				env: envOf(combination),
				provider,
				store,
			});
			expect(answer.providerId).toStartWith("id-test-");
			expect(provider.delivered.size).toBe(1);
		});
	}
});
