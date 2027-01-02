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
	overdueReason,
	runNewsletterTick,
	startTickTimer,
	type TickDeps,
	type TickIssue,
	tickKinds,
	tickSummary,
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
		expect(tickKinds(true)).toEqual(["weekly", "daily"]);
	});

	it("leaves For You out until its switch is on", () => {
		expect(tickKinds(false)).not.toContain("for-you");
		expect(tickKinds(false, true)).toEqual(["weekly", "for-you"]);
		expect(tickKinds(true, true)).toEqual([...NEWSLETTER_KINDS]);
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

describe("a step of the tick that fails", () => {
	it("does not stop the other kinds, the running sends or the late alert", async () => {
		const { deps, built, resumes, confirmRuns } = fakeDeps();
		const { build } = deps;
		const alerts: string[] = [];
		deps.alert = (subject) => alerts.push(subject);
		deps.kinds = ["weekly", "daily"];
		deps.build = (input) =>
			input.period.kind === "weekly"
				? Promise.reject(new Error("picks not readable"))
				: build(input);
		await expect(runNewsletterTick(sgt(19, 30), SENDING, deps)).rejects.toThrow(
			"weekly due: picks not readable"
		);
		expect(built).toContain("daily-2026-12-05");
		expect(resumes()).toBe(1);
		expect(confirmRuns()).toBe(1);
		expect(alerts).toEqual(["Newsletter weekly-2026-12-05 is overdue"]);
	});

	it("does not keep the import confirmations back", async () => {
		const { deps, confirmRuns } = fakeDeps();
		deps.resume = () => Promise.reject(new Error("provider down"));
		await expect(runNewsletterTick(sgt(10, 5), SENDING, deps)).rejects.toThrow(
			"resume: provider down"
		);
		expect(confirmRuns()).toBe(1);
	});
});

describe("the banners of a tick", () => {
	function watched() {
		const fake = fakeDeps();
		const order: string[] = [];
		const { build, start } = fake.deps;
		fake.deps.build = (input) => {
			order.push(`build ${input.period.slug}`);
			return build(input);
		};
		fake.deps.start = (id) => {
			order.push(`start ${id}`);
			return start(id);
		};
		fake.deps.makeBanners = () => {
			order.push("banners");
		};
		return { deps: fake.deps, order };
	}

	it("are made in the tick that made the draft, once its sends have begun", async () => {
		const { deps, order } = watched();
		await runNewsletterTick(sgt(10, 5), SENDING, deps);
		expect(order).toContain("build weekly-2026-12-05");
		expect(order).toContain("start id-weekly-2026-12-05");
		expect(order.at(-1)).toBe("banners");
		expect(order.filter((step) => step === "banners")).toHaveLength(1);
	});

	it("are made while sending is off, and after a step that failed", async () => {
		const off = watched();
		await runNewsletterTick(sgt(10, 5), DRAFTS_ONLY, off.deps);
		expect(off.order.at(-1)).toBe("banners");
		const broken = watched();
		broken.deps.resume = () => Promise.reject(new Error("provider down"));
		await expect(
			runNewsletterTick(sgt(10, 5), SENDING, broken.deps)
		).rejects.toThrow("provider down");
		expect(broken.order.at(-1)).toBe("banners");
	});

	it("are not made while the newsletter is off", async () => {
		const { deps, order } = watched();
		await runNewsletterTick(
			sgt(10, 5),
			{ ...SENDING, NEWSLETTER_ENABLED: "false" },
			deps
		);
		expect(order).toEqual([]);
	});
});

describe("a period skipped for too few picks", () => {
	const skipped = (updatedAt: Date) =>
		fakeDeps({
			"weekly:2026-12-05": { id: "quiet", status: "skipped", updatedAt },
		});

	it("is looked at again once its send is due", async () => {
		const { deps, started } = skipped(sgt(-14));
		const { build } = deps;
		const inputs: BuildIssueInput[] = [];
		deps.build = (input) => {
			inputs.push(input);
			return build(input);
		};
		deps.kinds = ["weekly"];
		await runNewsletterTick(sgt(9, 55), SENDING, deps);
		expect(inputs).toEqual([]);
		await runNewsletterTick(sgt(10, 5), SENDING, deps);
		expect(inputs).toMatchObject([{ replaceSkipped: true }]);
		expect(started).toEqual(["id-weekly-2026-12-05"]);
	});

	it("stays skipped when that look found too little too", async () => {
		const { deps, built, started } = skipped(sgt(10, 5));
		deps.kinds = ["weekly"];
		await runNewsletterTick(sgt(10, 10), SENDING, deps);
		expect(built).toEqual([]);
		expect(started).toEqual([]);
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

	it("keeps ticking after a tick fails, and alerts the team", async () => {
		const clock = timers();
		const lines: string[] = [];
		const alerts: string[] = [];
		const scheduler = startTickTimer(DRAFTS_ONLY, {
			...clock,
			alert: (subject, text) => alerts.push(`${subject}: ${text}`),
			log: (l) => lines.push(l),
			tick: () => Promise.reject(new Error("database down")),
		});
		await scheduler?.tick();
		expect(lines.at(-1)).toBe("newsletter: tick failed, database down");
		expect(alerts).toHaveLength(1);
		expect(alerts[0]).toContain("Newsletter tick failed");
		expect(alerts[0]).toContain("database down");
	});

	it("logs the next weekly send when it starts", () => {
		const clock = timers();
		const lines: string[] = [];
		const scheduler = startTickTimer(DRAFTS_ONLY, {
			...clock,
			log: (l) => lines.push(l),
			tick: () => Promise.resolve(),
		});
		expect(lines.at(-1)).toMatch(NEXT_WEEKLY_RE);
		scheduler?.stop();
	});
});

const NEXT_WEEKLY_RE =
	/next weekly weekly-\d{4}-\d{2}-\d{2} at \d{4}-\d{2}-\d{2}T\d{2}:00:00\.000Z/;

describe("overdueReason", () => {
	const period = {
		kind: "weekly" as const,
		periodKey: "2026-12-05",
		slug: "weekly-2026-12-05",
		scheduledAt: sgt(10),
		windowEnd: sgt(10),
		windowStart: sgt(10),
	};

	it("says nothing for a send that is on time or settled", () => {
		expect(overdueReason(period, "draft", sgt(10, 20))).toBeNull();
		expect(overdueReason(period, "sent", sgt(23))).toBeNull();
		expect(overdueReason(period, "skipped", sgt(23))).toBeNull();
		expect(overdueReason(period, "sending", sgt(12))).toBeNull();
	});

	it("flags a send that has not started after half an hour", () => {
		expect(overdueReason(period, "draft", sgt(10, 31))).toContain(
			"has not gone out 31 minutes"
		);
		expect(overdueReason(period, null, sgt(11))).toContain("no issue made");
		expect(overdueReason(period, "halted", sgt(11))).toContain("halted");
	});

	it("flags a send still going out after six hours", () => {
		expect(overdueReason(period, "sending", sgt(17))).toContain(
			"still going out 7 hours"
		);
	});
});

describe("overdue alerts in the tick", () => {
	it("alerts once per tick while the due weekly cannot go out", async () => {
		const { deps } = fakeDeps();
		const alerts: string[] = [];
		const lines: string[] = [];
		deps.alert = (subject, text) => alerts.push(`${subject}: ${text}`);
		deps.log = (l) => lines.push(l);
		deps.kinds = ["weekly"];
		// Drafts on, sending off: the draft is made but never starts.
		await runNewsletterTick(sgt(11), DRAFTS_ONLY, deps);
		expect(alerts).toHaveLength(1);
		expect(alerts[0]).toContain("weekly-2026-12-05 is overdue");
		expect(alerts[0]).toContain("NEWSLETTER_SEND_ENABLED is not true");
		expect(lines).toContain("newsletter tick: drafts made weekly-2026-12-05");
	});

	it("does not alert when the due weekly starts on time", async () => {
		const { deps, started } = fakeDeps();
		const alerts: string[] = [];
		deps.alert = (subject) => alerts.push(subject);
		deps.kinds = ["weekly"];
		await runNewsletterTick(sgt(10, 5), SENDING, deps);
		expect(started).toEqual(["id-weekly-2026-12-05"]);
		expect(alerts).toEqual([]);
	});
});

describe("tickSummary", () => {
	it("is null for a tick that did nothing", () => {
		expect(
			tickSummary({
				importConfirmations: 0,
				made: [],
				resumed: [],
				skippedEmpty: [],
				started: [],
			})
		).toBeNull();
	});
});
