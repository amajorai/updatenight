import { describe, expect, it, mock } from "bun:test";
import {
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
} from "@updatenight/config/newsletter";
import {
	NEWSLETTER_KINDS,
	type NewsletterKind,
} from "@updatenight/types/newsletter";
import type { BuildIssueInput } from "./issue.ts";
import {
	NEWSLETTER_FIRST_TICK_MS,
	NEWSLETTER_TICK_MS,
	runNewsletterTick,
	startTickTimer,
	type TickDeps,
	type TickIssue,
	tickKinds,
} from "./tick.ts";

// These tests cover the daily digest as it works once a paid plan sells it
// (DAILY_DIGEST_SOLD). Bun runs each test file on its own (--isolate).
mock.module("@updatenight/config/newsletter", () => ({
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
	DAILY_DIGEST_SOLD: true,
}));

const SECRET = "scheduler-test-secret-0123456789abcdefghi";
const DRAFTS_ONLY = {
	NODE_ENV: "test",
	NEWSLETTER_ENABLED: "true",
	NEWSLETTER_TOKEN_SECRET: SECRET,
	NEWSLETTER_USESEND_API_KEY: "us_test",
};
const SENDING = {
	...DRAFTS_ONLY,
	NEWSLETTER_SEND_ENABLED: "true",
	NEWSLETTER_PUBLIC_ENABLED: "true",
};

/** Saturday 5 Dec 2026 in Singapore at the given local hour and minute. */
function sgt(hour: number, minute = 0): Date {
	return new Date(Date.UTC(2026, 11, 5, hour - 8, minute));
}

function fakeDeps(existing: Record<string, TickIssue> = {}) {
	const issues = new Map(Object.entries(existing));
	const built: string[] = [];
	const started: string[] = [];
	let resumed = 0;
	let confirmations = 0;
	const deps: TickDeps = {
		build: (input: BuildIssueInput) => {
			built.push(input.period.slug);
			const key = `${input.period.kind}:${input.period.periodKey}`;
			issues.set(key, { id: `id-${input.period.slug}`, status: "draft" });
			return Promise.resolve({
				issueId: `id-${input.period.slug}`,
				status: "made",
			});
		},
		confirmImports: () => {
			confirmations++;
			return Promise.resolve(2);
		},
		findIssue: (kind: NewsletterKind, periodKey: string) =>
			Promise.resolve(issues.get(`${kind}:${periodKey}`) ?? null),
		start: (issueId) => {
			started.push(issueId);
			return Promise.resolve({ started: true });
		},
		resume: () => {
			resumed++;
			return Promise.resolve([]);
		},
		log: () => undefined,
	};
	return {
		deps,
		built,
		started,
		resumes: () => resumed,
		confirmRuns: () => confirmations,
	};
}

describe("tickKinds", () => {
	it("leaves the daily out while no plan sells it", () => {
		expect(tickKinds(false)).toEqual(["weekly"]);
		expect(tickKinds(true)).toEqual([...NEWSLETTER_KINDS]);
	});
});

describe("runNewsletterTick", () => {
	it("makes the due weekly and starts it when the send path is open", async () => {
		const { deps, built, started, resumes, confirmRuns } = fakeDeps();
		const report = await runNewsletterTick(sgt(10, 5), SENDING, deps);
		expect(built).toContain("weekly-2026-12-05");
		expect(started).toContain("id-weekly-2026-12-05");
		expect(report.started).toContain("weekly-2026-12-05");
		expect(resumes()).toBe(1);
		// The import confirmations go out with the sends, and are counted.
		expect(confirmRuns()).toBe(1);
		expect(report.importConfirmations).toBe(2);
	});

	it("only makes drafts while sending is off", async () => {
		const { deps, built, started, resumes, confirmRuns } = fakeDeps();
		const report = await runNewsletterTick(sgt(10, 5), DRAFTS_ONLY, deps);
		expect(built).toContain("weekly-2026-12-05");
		expect(started).toEqual([]);
		expect(resumes()).toBe(0);
		expect(confirmRuns()).toBe(0);
		expect(report.importConfirmations).toBe(0);
	});

	it("sends the draft an admin made and edited instead of making another", async () => {
		const { deps, built, started } = fakeDeps({
			"weekly:2026-12-05": { id: "edited", status: "draft" },
		});
		await runNewsletterTick(sgt(10, 5), SENDING, deps);
		expect(built).not.toContain("weekly-2026-12-05");
		expect(started).toContain("edited");
	});

	it("leaves an issue alone that is not a draft", async () => {
		const { deps, started } = fakeDeps({
			"weekly:2026-12-05": { id: "halted", status: "halted" },
			"daily:2026-12-04": { id: "sent", status: "sent" },
		});
		await runNewsletterTick(sgt(10, 5), SENDING, deps);
		expect(started).toEqual([]);
	});

	it("makes the next draft ahead of its send, and no earlier", async () => {
		const early = fakeDeps();
		// Saturday 18:30: the daily of 20:00 is 90 minutes away, too early.
		await runNewsletterTick(sgt(18, 30), DRAFTS_ONLY, early.deps);
		expect(early.built).not.toContain("daily-2026-12-05");
		const inTime = fakeDeps();
		await runNewsletterTick(sgt(19, 30), DRAFTS_ONLY, inTime.deps);
		expect(inTime.built).toContain("daily-2026-12-05");
	});

	it("makes nothing when the newsletter is off", async () => {
		const { deps, built, started } = fakeDeps();
		await runNewsletterTick(
			sgt(10, 5),
			{ ...SENDING, NEWSLETTER_ENABLED: "false" },
			deps
		);
		expect(built).toEqual([]);
		expect(started).toEqual([]);
	});

	it("does nothing on wrong settings", async () => {
		const { deps, built } = fakeDeps();
		await runNewsletterTick(
			sgt(10, 5),
			{ ...SENDING, NEWSLETTER_DAILY_HOUR: "x" },
			deps
		);
		expect(built).toEqual([]);
	});

	it("does not send an issue whose grace time passed", async () => {
		const { deps, started } = fakeDeps({
			"weekly:2026-11-28": { id: "old", status: "draft" },
		});
		// Wednesday 2 Dec: the weekly of 28 Nov is four days late.
		await runNewsletterTick(
			new Date("2026-12-02T04:00:00.000Z"),
			SENDING,
			deps
		);
		expect(started).not.toContain("old");
	});
});

describe("startTickTimer", () => {
	function timers() {
		const set: number[] = [];
		const work: (() => void)[] = [];
		return {
			set,
			work,
			setTimer: (fn: () => void, ms: number) => {
				set.push(ms);
				work.push(fn);
				return {};
			},
			clearTimer: () => undefined,
		};
	}

	it("stays off unless the newsletter or its send is on", () => {
		const clock = timers();
		const lines: string[] = [];
		expect(
			startTickTimer(
				{ NODE_ENV: "test" },
				{ ...clock, log: (l) => lines.push(l), tick: () => Promise.resolve() }
			)
		).toBeNull();
		expect(clock.set).toEqual([]);
	});

	it("stays off and says why on a wrong setting", () => {
		const clock = timers();
		const lines: string[] = [];
		expect(
			startTickTimer(
				{ NEWSLETTER_ENABLED: "yes" },
				{ ...clock, log: (l) => lines.push(l), tick: () => Promise.resolve() }
			)
		).toBeNull();
		expect(lines[0]).toContain("NEWSLETTER_ENABLED must be true or false");
	});

	it("ticks after the first wait and then every tick", async () => {
		const clock = timers();
		let ticks = 0;
		const scheduler = startTickTimer(DRAFTS_ONLY, {
			...clock,
			log: () => undefined,
			tick: () => {
				ticks++;
				return Promise.resolve();
			},
		});
		expect(scheduler).not.toBeNull();
		expect(clock.set).toEqual([NEWSLETTER_FIRST_TICK_MS]);
		clock.work[0]?.();
		await Promise.resolve();
		await Promise.resolve();
		expect(ticks).toBe(1);
		expect(clock.set).toEqual([NEWSLETTER_FIRST_TICK_MS, NEWSLETTER_TICK_MS]);
		scheduler?.stop();
	});

	it("keeps ticking after a tick fails", async () => {
		const clock = timers();
		const lines: string[] = [];
		const scheduler = startTickTimer(DRAFTS_ONLY, {
			...clock,
			log: (l) => lines.push(l),
			tick: () => Promise.reject(new Error("database down")),
		});
		await scheduler?.tick();
		expect(lines.at(-1)).toBe("newsletter: database down");
	});
});
